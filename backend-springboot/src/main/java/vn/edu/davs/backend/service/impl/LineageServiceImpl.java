package vn.edu.davs.backend.service.impl;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.davs.backend.common.exception.DavsException;
import vn.edu.davs.backend.dao.IAiTrainingJobDao;
import vn.edu.davs.backend.dao.IAiTrainingJobDao.AiTrainingJobRow;
import vn.edu.davs.backend.dao.IDashboardDao;
import vn.edu.davs.backend.dao.IDataPipelineDao;
import vn.edu.davs.backend.dao.IDataPipelineDao.DataPipelineRow;
import vn.edu.davs.backend.dao.IWorkbookDao;
import vn.edu.davs.backend.dto.DashboardDto;
import vn.edu.davs.backend.dto.LineageGraphDto;
import vn.edu.davs.backend.dto.LineageGraphDto.LineageEdgeDto;
import vn.edu.davs.backend.dto.LineageGraphDto.LineageNodeDto;
import vn.edu.davs.backend.enu.Capability;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.enu.SiteRole;
import vn.edu.davs.backend.model.DavsUser;
import vn.edu.davs.backend.model.ResourceRef;
import vn.edu.davs.backend.service.LineageService;
import vn.edu.davs.backend.service.PermissionService;

/**
 * Resolves upstream & downstream lineage across Source -> Data Pipeline -> Clean Dataset -> AI Jobs / Dashboards
 * while strictly enforcing ownership and view permissions (no cross-user IDOR leaks).
 */
@Service
public class LineageServiceImpl implements LineageService {

    private final IDataPipelineDao pipelineDao;
    private final IAiTrainingJobDao aiJobDao;
    private final IWorkbookDao workbookDao;
    private final IDashboardDao dashboardDao;
    private final PermissionService permissionService;

    @Autowired
    public LineageServiceImpl(
            IDataPipelineDao pipelineDao,
            IAiTrainingJobDao aiJobDao,
            IWorkbookDao workbookDao,
            IDashboardDao dashboardDao,
            PermissionService permissionService
    ) {
        this.pipelineDao = pipelineDao;
        this.aiJobDao = aiJobDao;
        this.workbookDao = workbookDao;
        this.dashboardDao = dashboardDao;
        this.permissionService = permissionService;
    }

    public LineageServiceImpl(
            IDataPipelineDao pipelineDao,
            IAiTrainingJobDao aiJobDao,
            IWorkbookDao workbookDao,
            IDashboardDao dashboardDao
    ) {
        this(pipelineDao, aiJobDao, workbookDao, dashboardDao, null);
    }

    @Override
    @Transactional(readOnly = true)
    public LineageGraphDto getLineage(String resourceType, UUID resourceId, DavsUser actor) {
        if (actor == null || actor.getId() == null) {
            throw new DavsException(ErrorCode.ERR_AUTH_05);
        }
        if (resourceId == null) {
            throw new DavsException(ErrorCode.ERR_PRJ_01);
        }
        boolean isAdmin = actor.getSiteRole() == SiteRole.SITE_ADMIN;
        String type = resourceType != null ? resourceType.trim().toUpperCase(Locale.ROOT) : "WORKBOOK";
        Map<String, LineageNodeDto> nodeMap = new LinkedHashMap<>();
        List<LineageEdgeDto> edges = new ArrayList<>();

        if ("PIPELINE".equals(type)) {
            DataPipelineRow pipe = pipelineDao.findById(resourceId)
                    .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_01));
            if (!isAdmin && !actor.getId().equals(pipe.ownerId())) {
                throw new DavsException(ErrorCode.ERR_PRJ_03);
            }
            appendPipelineLineage(pipe, actor, isAdmin, nodeMap, edges);
        } else if ("AI_JOB".equals(type)) {
            AiTrainingJobRow job = aiJobDao.findById(resourceId)
                    .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_01));
            if (!isAdmin && !actor.getId().equals(job.ownerId())) {
                throw new DavsException(ErrorCode.ERR_PRJ_03);
            }
            addWorkbookNode(job.datasetId(), nodeMap);
            String jobNodeId = "ai:" + job.id();
            nodeMap.putIfAbsent(jobNodeId, new LineageNodeDto(jobNodeId, "AI_JOB", job.name(), "/ai-studio"));
            edges.add(new LineageEdgeDto("wb:" + job.datasetId(), jobNodeId, "Huấn luyện " + job.algorithm()));
            if (job.outputWorkbookId() != null) {
                addWorkbookNode(job.outputWorkbookId(), nodeMap);
                edges.add(new LineageEdgeDto(jobNodeId, "wb:" + job.outputWorkbookId(), "Xuất kết quả dự đoán"));
                appendDashboardsForWorkbook(job.outputWorkbookId(), actor, isAdmin, nodeMap, edges);
            }
        } else {
            // WORKBOOK or DASHBOARD
            UUID workbookId = resourceId;
            if ("DASHBOARD".equals(type)) {
                DashboardDto dash = dashboardDao.findById(resourceId)
                        .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_01));
                if (!canViewDashboard(actor, isAdmin, dash)) {
                    throw new DavsException(ErrorCode.ERR_PRJ_03);
                }
                if (dash.workbookId() != null) {
                    workbookId = dash.workbookId();
                }
            } else {
                IWorkbookDao.WorkbookRow wb = workbookDao.findById(workbookId)
                        .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_01));
                if (!canViewWorkbook(actor, isAdmin, wb)) {
                    throw new DavsException(ErrorCode.ERR_PRJ_03);
                }
            }

            addWorkbookNode(workbookId, nodeMap);
            for (DataPipelineRow pipe : pipelineDao.findBySourceOrCleanWorkbook(workbookId)) {
                if (isAdmin || actor.getId().equals(pipe.ownerId())) {
                    appendPipelineLineage(pipe, actor, isAdmin, nodeMap, edges);
                }
            }
            for (AiTrainingJobRow job : aiJobDao.findByDatasetOrOutputWorkbook(workbookId)) {
                if (isAdmin || actor.getId().equals(job.ownerId())) {
                    String jobNodeId = "ai:" + job.id();
                    nodeMap.putIfAbsent(jobNodeId, new LineageNodeDto(jobNodeId, "AI_JOB", job.name(), "/ai-studio"));
                    edges.add(new LineageEdgeDto("wb:" + job.datasetId(), jobNodeId, "Huấn luyện " + job.algorithm()));
                    if (job.outputWorkbookId() != null) {
                        addWorkbookNode(job.outputWorkbookId(), nodeMap);
                        edges.add(new LineageEdgeDto(jobNodeId, "wb:" + job.outputWorkbookId(), "Xuất kết quả"));
                    }
                }
            }
            appendDashboardsForWorkbook(workbookId, actor, isAdmin, nodeMap, edges);
        }

        return new LineageGraphDto(new ArrayList<>(nodeMap.values()), edges);
    }

    private boolean canViewWorkbook(DavsUser actor, boolean isAdmin, IWorkbookDao.WorkbookRow wb) {
        if (isAdmin || actor.getId().equals(wb.ownerId())) {
            return true;
        }
        return permissionService != null
                && permissionService.can(actor, Capability.VIEW, ResourceRef.workbook(wb.id()));
    }

    private boolean canViewDashboard(DavsUser actor, boolean isAdmin, DashboardDto dash) {
        if (isAdmin || actor.getId().equals(dash.createdBy())) {
            return true;
        }
        if (permissionService == null) {
            return false;
        }
        if (permissionService.can(actor, Capability.VIEW, ResourceRef.dashboard(dash.id()))) {
            return true;
        }
        return dash.workbookId() != null
                && permissionService.can(actor, Capability.VIEW, ResourceRef.workbook(dash.workbookId()));
    }

    private void appendPipelineLineage(
            DataPipelineRow pipe,
            DavsUser actor,
            boolean isAdmin,
            Map<String, LineageNodeDto> nodeMap,
            List<LineageEdgeDto> edges
    ) {
        String sourceNodeId = "MYSQL".equalsIgnoreCase(pipe.sourceType())
                ? "mysql:" + pipe.sourceId()
                : "wb:" + pipe.sourceId();
        if ("MYSQL".equalsIgnoreCase(pipe.sourceType())) {
            String label = pipe.tableName() != null ? "MySQL · " + pipe.tableName() : "MySQL Connection";
            nodeMap.putIfAbsent(
                    sourceNodeId,
                    new LineageNodeDto(sourceNodeId, "MYSQL", label, "/sql-workspace?sourceType=MYSQL&sourceId=" + pipe.sourceId())
            );
        } else {
            addWorkbookNode(pipe.sourceId(), nodeMap);
        }

        String pipeNodeId = "pipe:" + pipe.id();
        nodeMap.putIfAbsent(pipeNodeId, new LineageNodeDto(pipeNodeId, "PIPELINE", pipe.name(), "/pipeline"));
        edges.add(new LineageEdgeDto(sourceNodeId, pipeNodeId, "Dữ liệu thô"));

        if (pipe.cleanWorkbookId() != null) {
            addWorkbookNode(pipe.cleanWorkbookId(), nodeMap);
            edges.add(new LineageEdgeDto(pipeNodeId, "wb:" + pipe.cleanWorkbookId(), "Dữ liệu sạch"));
            appendDashboardsForWorkbook(pipe.cleanWorkbookId(), actor, isAdmin, nodeMap, edges);
        }
    }

    private void addWorkbookNode(UUID workbookId, Map<String, LineageNodeDto> nodeMap) {
        if (workbookId == null) {
            return;
        }
        String key = "wb:" + workbookId;
        if (nodeMap.containsKey(key)) {
            return;
        }
        String name = workbookDao.findById(workbookId)
                .map(IWorkbookDao.WorkbookRow::name)
                .orElse("Workbook " + workbookId.toString().substring(0, 8));
        nodeMap.put(key, new LineageNodeDto(key, "WORKBOOK", name, "/sheets/new/edit?workbookId=" + workbookId));
    }

    private void appendDashboardsForWorkbook(
            UUID workbookId,
            DavsUser actor,
            boolean isAdmin,
            Map<String, LineageNodeDto> nodeMap,
            List<LineageEdgeDto> edges
    ) {
        if (workbookId == null) {
            return;
        }
        List<DashboardDto> dashboards = dashboardDao.findByWorkbookId(workbookId);
        if (dashboards == null) {
            return;
        }
        for (DashboardDto dash : dashboards) {
            if (!canViewDashboard(actor, isAdmin, dash)) {
                continue;
            }
            String dashId = "dash:" + dash.id();
            nodeMap.putIfAbsent(dashId, new LineageNodeDto(dashId, "DASHBOARD", dash.name(), "/dashboards/" + dash.id()));
            edges.add(new LineageEdgeDto("wb:" + workbookId, dashId, "Trực quan hóa"));
        }
    }
}
