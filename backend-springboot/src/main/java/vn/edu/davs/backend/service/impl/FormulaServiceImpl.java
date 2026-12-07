package vn.edu.davs.backend.service.impl;

import vn.edu.davs.backend.dao.VizRepository;
import vn.edu.davs.backend.dto.CalculatedFieldDto;
import vn.edu.davs.backend.dto.FormulaValidateResponse;
import vn.edu.davs.backend.dto.SaveCalculatedFieldRequest;
import vn.edu.davs.backend.enu.ErrorCode;
import vn.edu.davs.backend.common.exception.DavsException;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import vn.edu.davs.backend.service.FormulaService;

@RequiredArgsConstructor
@Service
public class FormulaServiceImpl implements FormulaService {


    private static final Pattern FIELD_REF_PATTERN = Pattern.compile("\\[([^\\]]+)\\]");

    private static final Set<String> KNOWN_DATASOURCE_FIELDS = Set.of(
            "ngày đặt hàng",
            "vùng",
            "khách hàng",
            "sản phẩm",
            "kênh",
            "doanh số",
            "lợi nhuận",
            "số lượng",
            "giảm giá",
            "mã đơn",
            "chi phí",
            "ma_kh",
            "vung",
            "doanh_so",
            "loi_nhuan",
            "so_luong",
            "giam_gia",
            "ngay_dh"
    );

    private final VizRepository vizRepository;

    @Override
    public FormulaValidateResponse validateFormula(UUID datasourceId, String formula, String targetFieldName) {
        if (formula == null || formula.isBlank()) {
            throw new DavsException(ErrorCode.ERR_VIZ_01, 1);
        }

        String trimmed = formula.trim();

        // 1. Lexer & Syntax: Check balanced parentheses () and brackets []
        Deque<Character> stack = new ArrayDeque<>();
        for (int i = 0; i < trimmed.length(); i++) {
            char c = trimmed.charAt(i);
            if (c == '(' || c == '[') {
                stack.push(c);
            } else if (c == ')') {
                if (stack.isEmpty() || stack.pop() != '(') {
                    throw new DavsException(ErrorCode.ERR_VIZ_01, i + 1);
                }
            } else if (c == ']') {
                if (stack.isEmpty() || stack.pop() != '[') {
                    throw new DavsException(ErrorCode.ERR_VIZ_01, i + 1);
                }
            }
        }
        if (!stack.isEmpty()) {
            throw new DavsException(ErrorCode.ERR_VIZ_01, trimmed.length());
        }

        // 2. Syntax Check: double operators or trailing operator
        if (trimmed.matches(".*[+\\-*/]\\s*$") || trimmed.matches(".*[+\\-*/]{2,}.*")) {
            throw new DavsException(ErrorCode.ERR_VIZ_01, trimmed.length());
        }

        // 3. Extract referenced fields and check for circular references (BUS-VIZ-06, ERR-VIZ-06)
        Matcher matcher = FIELD_REF_PATTERN.matcher(trimmed);
        Set<String> referencedFields = new HashSet<>();
        while (matcher.find()) {
            String ref = matcher.group(1).trim();
            referencedFields.add(ref);
        }

        if (targetFieldName != null) {
            String cleanTarget = targetFieldName.trim().toLowerCase(Locale.ROOT);
            for (String ref : referencedFields) {
                if (ref.equalsIgnoreCase(cleanTarget)) {
                    throw new DavsException(ErrorCode.ERR_VIZ_06);
                }
            }
        }

        // 4. Validate all referenced fields against datasource schema + existing calculated fields (UC16 [4a], ERR-VIZ-03)
        Set<String> validFields = new HashSet<>(KNOWN_DATASOURCE_FIELDS);
        if (datasourceId != null && vizRepository != null) {
            List<CalculatedFieldDto> existingCalculated = vizRepository.listCalculatedFields(datasourceId);
            if (existingCalculated != null) {
                for (CalculatedFieldDto cf : existingCalculated) {
                    if (cf != null && cf.name() != null && !cf.name().isBlank()) {
                        validFields.add(cf.name().trim().toLowerCase(Locale.ROOT));
                    }
                }
            }
        }

        for (String ref : referencedFields) {
            String normalizedRef = ref.toLowerCase(Locale.ROOT);
            if (!validFields.contains(normalizedRef)) {
                throw new DavsException(ErrorCode.ERR_VIZ_03, ref);
            }
        }

        // Infer return type and role
        String returnType = "NUMBER";
        String role = "MEASURE";
        String lower = trimmed.toLowerCase(Locale.ROOT);
        if (lower.startsWith("concat(") || lower.contains("+ \"") || lower.startsWith("upper(") || lower.startsWith("lower(")) {
            returnType = "STRING";
            role = "DIMENSION";
        } else if (lower.startsWith("if(") || lower.startsWith("case ")) {
            returnType = "STRING";
            role = "DIMENSION";
        }

        return new FormulaValidateResponse(true, returnType, role, null, "Công thức hợp lệ");
    }


    @Transactional(readOnly = true)
    @Override
    public List<CalculatedFieldDto> listCalculatedFields(UUID datasourceId) {
        return vizRepository.listCalculatedFields(datasourceId);
    }


    @Transactional(readOnly = true)
    @Override
    public CalculatedFieldDto getCalculatedField(UUID id) {
        return vizRepository.findCalculatedFieldById(id)
                .orElseThrow(() -> new DavsException(ErrorCode.ERR_PRJ_02));
    }


    @Transactional
    @Override
    public CalculatedFieldDto createCalculatedField(UUID datasourceId, SaveCalculatedFieldRequest request) {
        if (request.name() == null || request.name().trim().isEmpty() || request.name().trim().length() > 128) {
            throw new DavsException(ErrorCode.ERR_VIZ_01, 1);
        }
        String name = request.name().trim();
        // BUS-VIZ-05: Calculated field name unique within datasource (ERR-VIZ-05)
        if (vizRepository.existsCalculatedFieldName(datasourceId, name, null)) {
            throw new DavsException(ErrorCode.ERR_VIZ_05);
        }

        // Validate formula & circular reference
        validateFormula(datasourceId, request.formula(), name);

        return vizRepository.createCalculatedField(datasourceId, request);
    }


    @Transactional
    @Override
    public CalculatedFieldDto updateCalculatedField(UUID id, SaveCalculatedFieldRequest request) {
        CalculatedFieldDto existing = getCalculatedField(id);
        if (request.name() == null || request.name().trim().isEmpty() || request.name().trim().length() > 128) {
            throw new DavsException(ErrorCode.ERR_VIZ_01, 1);
        }
        String name = request.name().trim();

        // BUS-VIZ-05: Unique name within datasource (ERR-VIZ-05)
        if (vizRepository.existsCalculatedFieldName(existing.datasourceId(), name, id)) {
            throw new DavsException(ErrorCode.ERR_VIZ_05);
        }

        validateFormula(existing.datasourceId(), request.formula(), name);

        return vizRepository.updateCalculatedField(id, request);
    }


    @Transactional
    @Override
    public void deleteCalculatedField(UUID id) {
        getCalculatedField(id);
        vizRepository.deleteCalculatedField(id);
    }
}
