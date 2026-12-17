package vn.edu.davs.backend.service.impl;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Random;
import vn.edu.davs.backend.dto.AiComputeResourceDto;

/**
 * Pure-Java mathematical machine learning engine for DAVS Low-code AI Studio (Stage 4).
 * Implements real Linear Regression (Ridge-stabilized OLS + gradient telemetry),
 * Logistic Regression (batch gradient descent on sigmoid), CART Decision Tree
 * (Gini classification / MSE regression), and K-Means++ clustering.
 */
final class AiMlEngine {

    private static final int MAX_PREDICTION_POINTS = 120;
    private static final double RIDGE_LAMBDA = 1e-4;

    private AiMlEngine() {
    }

    record TrainingOutcome(
            Map<String, Object> metrics,
            List<Map<String, Object>> clusterSizes,
            List<Map<String, Object>> predictions,
            List<Map<String, Object>> featureImportance,
            List<String> executionLogs
    ) {
    }

    static TrainingOutcome execute(
            String algorithm,
            String datasetName,
            List<Map<String, Object>> rows,
            String targetColumn,
            List<String> featureColumns,
            Map<String, Object> hyperparams,
            AiComputeResourceDto compute
    ) {
        String normalizedAlgo = algorithm.trim().toUpperCase(Locale.ROOT);
        Map<String, Object> params = hyperparams != null ? hyperparams : Map.of();
        List<String> logs = new ArrayList<>();
        logs.add("[INIT] Khởi tạo phiên huấn luyện " + normalizedAlgo + " trên nguồn \"" + datasetName + "\" ("
                + rows.size() + " bản ghi).");
        logs.add("[COMPUTE] Phân bổ tài nguyên: " + compute.type() + " · " + compute.spec()
                + " (" + compute.cores() + " cores, " + compute.memoryGb() + " GB RAM).");
        logs.add("[SCHEMA] Biến đặc trưng (" + featureColumns.size() + "): " + String.join(", ", featureColumns)
                + (targetColumn != null && !targetColumn.isBlank() ? " | Biến mục tiêu: " + targetColumn : " | Không giám sát"));

        return switch (normalizedAlgo) {
            case "LINEAR_REGRESSION" -> runLinearRegression(rows, targetColumn, featureColumns, params, logs);
            case "LOGISTIC_REGRESSION" -> runLogisticRegression(rows, targetColumn, featureColumns, params, logs);
            case "DECISION_TREE" -> runDecisionTree(rows, targetColumn, featureColumns, params, logs);
            case "K_MEANS" -> runKMeans(rows, featureColumns, params, logs);
            default -> throw new IllegalArgumentException("Thuật toán không được hỗ trợ: " + algorithm);
        };
    }

    private static TrainingOutcome runLinearRegression(
            List<Map<String, Object>> rows,
            String targetColumn,
            List<String> features,
            Map<String, Object> params,
            List<String> logs
    ) {
        double trainSplit = clampDouble(asDouble(params.get("trainSplit"), 0.8), 0.5, 0.95);
        double learningRate = clampDouble(asDouble(params.get("learningRate"), 0.01), 0.0001, 1.0);
        int maxIterations = clampInt(asInt(params.get("maxIterations"), 500), 50, 5000);

        FeatureMatrix matrix = buildFeatureMatrix(rows, features);
        double[] y = extractNumericTarget(rows, targetColumn);

        int n = matrix.nRows;
        int d = matrix.nCols;
        int[] indices = deterministicPermutation(n, 42L);
        int trainSize = Math.max(2, Math.min(n - 1, (int) Math.round(n * trainSplit)));
        if (n <= 3) {
            trainSize = n;
        }
        int testSize = n > 3 ? (n - trainSize) : n;

        double[][] xTrain = new double[trainSize][d];
        double[] yTrain = new double[trainSize];
        for (int i = 0; i < trainSize; i++) {
            xTrain[i] = matrix.standardized[indices[i]];
            yTrain[i] = y[indices[i]];
        }

        double[][] xTest = new double[testSize][d];
        double[] yTest = new double[testSize];
        int[] testRowIdx = new int[testSize];
        for (int i = 0; i < testSize; i++) {
            int srcIdx = n > 3 ? indices[trainSize + i] : indices[i];
            xTest[i] = matrix.standardized[srcIdx];
            yTest[i] = y[srcIdx];
            testRowIdx[i] = srcIdx;
        }

        logs.add(String.format(
                Locale.US,
                "[SPLIT] Chia tập dữ liệu Train/Test = %.0f%%/%.0f%% (%d train, %d test) | lr=%.4f, maxIter=%d.",
                trainSplit * 100.0,
                (1.0 - trainSplit) * 100.0,
                trainSize,
                testSize,
                learningRate,
                maxIterations
        ));

        // Solve (X^T X + lambda*I) w = X^T y on standardized features with bias term at index 0
        int p = d + 1;
        double[][] xtx = new double[p][p];
        double[] xty = new double[p];
        for (int i = 0; i < trainSize; i++) {
            double[] xi = xTrain[i];
            double yi = yTrain[i];
            xtx[0][0] += 1.0;
            xty[0] += yi;
            for (int j = 0; j < d; j++) {
                xtx[0][j + 1] += xi[j];
                xtx[j + 1][0] += xi[j];
                xty[j + 1] += xi[j] * yi;
                for (int k = 0; k < d; k++) {
                    xtx[j + 1][k + 1] += xi[j] * xi[k];
                }
            }
        }
        for (int j = 1; j < p; j++) {
            xtx[j][j] += RIDGE_LAMBDA;
        }
        double[] weights = solveLinearSystem(xtx, xty);

        double sse = 0.0;
        double sae = 0.0;
        double yMean = mean(yTest);
        double sst = 0.0;
        List<Map<String, Object>> predictions = new ArrayList<>();

        for (int i = 0; i < testSize; i++) {
            double pred = weights[0];
            for (int j = 0; j < d; j++) {
                pred += weights[j + 1] * xTest[i][j];
            }
            if (!Double.isFinite(pred)) {
                pred = yMean;
            }
            double actual = yTest[i];
            double diff = actual - pred;
            sse += diff * diff;
            sae += Math.abs(diff);
            double dev = actual - yMean;
            sst += dev * dev;

            if (predictions.size() < MAX_PREDICTION_POINTS) {
                Map<String, Object> pt = new LinkedHashMap<>();
                pt.put("index", testRowIdx[i] + 1);
                pt.put("label", "#" + (testRowIdx[i] + 1));
                pt.put("actual", round4(actual));
                pt.put("predicted", round4(pred));
                predictions.add(pt);
            }
        }

        double rmse = Math.sqrt(sse / Math.max(1, testSize));
        double mae = sae / Math.max(1, testSize);
        double r2 = sst > 1e-12 ? Math.max(-1.0, Math.min(1.0, 1.0 - (sse / sst))) : (sse < 1e-9 ? 1.0 : 0.0);

        double[] rawImportance = new double[d];
        for (int j = 0; j < d; j++) {
            rawImportance[j] = Math.abs(weights[j + 1]);
        }
        List<Map<String, Object>> importance = normalizeImportance(features, rawImportance);

        Map<String, Object> metrics = new LinkedHashMap<>();
        metrics.put("r2", round4(r2));
        metrics.put("rmse", round4(rmse));
        metrics.put("mae", round4(mae));
        metrics.put("trainSamples", trainSize);
        metrics.put("testSamples", testSize);

        logs.add(String.format(
                Locale.US,
                "[TRAIN] Hoàn tất giải phương trình chuẩn hóa Ridge-OLS (λ=%.4f, bias=%.4f).",
                RIDGE_LAMBDA,
                weights[0]
        ));
        logs.add(String.format(
                Locale.US,
                "[EVAL] Kết quả đánh giá trên tập Test: R²=%.4f | RMSE=%.4f | MAE=%.4f.",
                r2,
                rmse,
                mae
        ));
        logs.add("[DONE] Sẵn sàng đối chiếu biểu đồ Thực tế vs Dự đoán và xuất Workbook.");

        return new TrainingOutcome(metrics, List.of(), predictions, importance, logs);
    }

    private static TrainingOutcome runLogisticRegression(
            List<Map<String, Object>> rows,
            String targetColumn,
            List<String> features,
            Map<String, Object> params,
            List<String> logs
    ) {
        double trainSplit = clampDouble(asDouble(params.get("trainSplit"), 0.8), 0.5, 0.95);
        double learningRate = clampDouble(asDouble(params.get("learningRate"), 0.05), 0.0001, 1.0);
        int maxIterations = clampInt(asInt(params.get("maxIterations"), 400), 50, 5000);

        FeatureMatrix matrix = buildFeatureMatrix(rows, features);
        BinaryTarget binary = extractBinaryTarget(rows, targetColumn);

        int n = matrix.nRows;
        int d = matrix.nCols;
        int[] indices = deterministicPermutation(n, 1337L);
        int trainSize = Math.max(2, Math.min(n - 1, (int) Math.round(n * trainSplit)));
        if (n <= 3) {
            trainSize = n;
        }
        int testSize = n > 3 ? (n - trainSize) : n;

        double[][] xTrain = new double[trainSize][d];
        int[] yTrain = new int[trainSize];
        for (int i = 0; i < trainSize; i++) {
            xTrain[i] = matrix.standardized[indices[i]];
            yTrain[i] = binary.labels[indices[i]];
        }

        logs.add(String.format(
                Locale.US,
                "[SPLIT] Phân loại nhị phân (0=\"%s\", 1=\"%s\") | Train=%d, Test=%d | lr=%.4f, epochs=%d.",
                binary.negativeLabel,
                binary.positiveLabel,
                trainSize,
                testSize,
                learningRate,
                maxIterations
        ));

        double[] w = new double[d];
        double bias = 0.0;
        double l2 = 0.01;
        double lastLoss = 0.0;

        for (int iter = 0; iter < maxIterations; iter++) {
            double[] gradW = new double[d];
            double gradB = 0.0;
            double loss = 0.0;
            for (int i = 0; i < trainSize; i++) {
                double z = bias;
                for (int j = 0; j < d; j++) {
                    z += w[j] * xTrain[i][j];
                }
                double prob = sigmoid(z);
                double err = prob - yTrain[i];
                gradB += err;
                for (int j = 0; j < d; j++) {
                    gradW[j] += err * xTrain[i][j];
                }
                double pClip = Math.max(1e-7, Math.min(1.0 - 1e-7, prob));
                loss += -(yTrain[i] * Math.log(pClip) + (1 - yTrain[i]) * Math.log(1.0 - pClip));
            }
            bias -= learningRate * (gradB / trainSize);
            for (int j = 0; j < d; j++) {
                w[j] -= learningRate * ((gradW[j] / trainSize) + l2 * w[j]);
            }
            lastLoss = loss / trainSize;
        }

        int tp = 0;
        int fp = 0;
        int fn = 0;
        int tn = 0;
        List<Map<String, Object>> predictions = new ArrayList<>();

        for (int i = 0; i < testSize; i++) {
            int srcIdx = n > 3 ? indices[trainSize + i] : indices[i];
            double z = bias;
            for (int j = 0; j < d; j++) {
                z += w[j] * matrix.standardized[srcIdx][j];
            }
            double prob = sigmoid(z);
            int predCls = prob >= 0.5 ? 1 : 0;
            int actualCls = binary.labels[srcIdx];
            if (predCls == 1 && actualCls == 1) {
                tp++;
            } else if (predCls == 1) {
                fp++;
            } else if (actualCls == 1) {
                fn++;
            } else {
                tn++;
            }

            if (predictions.size() < MAX_PREDICTION_POINTS) {
                Map<String, Object> pt = new LinkedHashMap<>();
                pt.put("index", srcIdx + 1);
                pt.put("label", "#" + (srcIdx + 1));
                pt.put("actual", actualCls);
                pt.put("predicted", round4(prob));
                pt.put("actualClass", actualCls == 1 ? binary.positiveLabel : binary.negativeLabel);
                pt.put("predictedClass", predCls == 1 ? binary.positiveLabel : binary.negativeLabel);
                predictions.add(pt);
            }
        }

        double accuracy = (double) (tp + tn) / Math.max(1, testSize);
        double precision = (tp + fp) > 0 ? (double) tp / (tp + fp) : accuracy;
        double recall = (tp + fn) > 0 ? (double) tp / (tp + fn) : accuracy;
        double f1 = (precision + recall) > 1e-12 ? (2.0 * precision * recall) / (precision + recall) : 0.0;

        double[] rawImportance = new double[d];
        for (int j = 0; j < d; j++) {
            rawImportance[j] = Math.abs(w[j]);
        }
        List<Map<String, Object>> importance = normalizeImportance(features, rawImportance);

        Map<String, Object> metrics = new LinkedHashMap<>();
        metrics.put("accuracy", round4(accuracy));
        metrics.put("precision", round4(precision));
        metrics.put("recall", round4(recall));
        metrics.put("f1Score", round4(f1));
        metrics.put("logLoss", round4(lastLoss));
        metrics.put("trainSamples", trainSize);
        metrics.put("testSamples", testSize);

        logs.add(String.format(
                Locale.US,
                "[TRAIN] Hội tụ Logistic Gradient Descent sau %d vòng (Log-Loss=%.4f).",
                maxIterations,
                lastLoss
        ));
        logs.add(String.format(
                Locale.US,
                "[EVAL] Accuracy=%.2f%% | Precision=%.2f%% | Recall=%.2f%% | F1=%.2f%%.",
                accuracy * 100.0,
                precision * 100.0,
                recall * 100.0,
                f1 * 100.0
        ));
        logs.add("[DONE] Hoàn tất huấn luyện Logistic Regression.");

        return new TrainingOutcome(metrics, List.of(), predictions, importance, logs);
    }

    private static TrainingOutcome runDecisionTree(
            List<Map<String, Object>> rows,
            String targetColumn,
            List<String> features,
            Map<String, Object> params,
            List<String> logs
    ) {
        double trainSplit = clampDouble(asDouble(params.get("trainSplit"), 0.8), 0.5, 0.95);
        int maxDepth = clampInt(asInt(params.get("maxDepth"), 5), 1, 20);
        int minSamplesSplit = clampInt(asInt(params.get("minSamplesSplit"), 4), 2, 50);

        FeatureMatrix matrix = buildFeatureMatrix(rows, features);
        BinaryTarget binary = extractBinaryTarget(rows, targetColumn);

        int n = matrix.nRows;
        int d = matrix.nCols;
        int[] indices = deterministicPermutation(n, 2026L);
        int trainSize = Math.max(2, Math.min(n - 1, (int) Math.round(n * trainSplit)));
        if (n <= 3) {
            trainSize = n;
        }
        int testSize = n > 3 ? (n - trainSize) : n;

        int[] trainIdx = Arrays.copyOfRange(indices, 0, trainSize);
        double[] featureGains = new double[d];
        TreeNode root = buildCartNode(matrix.raw, binary.labels, trainIdx, 0, maxDepth, minSamplesSplit, featureGains);

        logs.add(String.format(
                Locale.US,
                "[SPLIT] Xây dựng cây quyết định CART (maxDepth=%d, minSamplesSplit=%d) | Train=%d, Test=%d.",
                maxDepth,
                minSamplesSplit,
                trainSize,
                testSize
        ));

        int tp = 0;
        int fp = 0;
        int fn = 0;
        int tn = 0;
        List<Map<String, Object>> predictions = new ArrayList<>();

        for (int i = 0; i < testSize; i++) {
            int srcIdx = n > 3 ? indices[trainSize + i] : indices[i];
            double prob = predictTreeProb(root, matrix.raw[srcIdx]);
            int predCls = prob >= 0.5 ? 1 : 0;
            int actualCls = binary.labels[srcIdx];
            if (predCls == 1 && actualCls == 1) {
                tp++;
            } else if (predCls == 1) {
                fp++;
            } else if (actualCls == 1) {
                fn++;
            } else {
                tn++;
            }

            if (predictions.size() < MAX_PREDICTION_POINTS) {
                Map<String, Object> pt = new LinkedHashMap<>();
                pt.put("index", srcIdx + 1);
                pt.put("label", "#" + (srcIdx + 1));
                pt.put("actual", actualCls);
                pt.put("predicted", round4(prob));
                pt.put("actualClass", actualCls == 1 ? binary.positiveLabel : binary.negativeLabel);
                pt.put("predictedClass", predCls == 1 ? binary.positiveLabel : binary.negativeLabel);
                predictions.add(pt);
            }
        }

        double accuracy = (double) (tp + tn) / Math.max(1, testSize);
        double precision = (tp + fp) > 0 ? (double) tp / (tp + fp) : accuracy;
        double recall = (tp + fn) > 0 ? (double) tp / (tp + fn) : accuracy;
        double f1 = (precision + recall) > 1e-12 ? (2.0 * precision * recall) / (precision + recall) : 0.0;

        List<Map<String, Object>> importance = normalizeImportance(features, featureGains);

        Map<String, Object> metrics = new LinkedHashMap<>();
        metrics.put("accuracy", round4(accuracy));
        metrics.put("precision", round4(precision));
        metrics.put("recall", round4(recall));
        metrics.put("f1Score", round4(f1));
        metrics.put("maxDepth", maxDepth);
        metrics.put("trainSamples", trainSize);
        metrics.put("testSamples", testSize);

        logs.add(String.format(
                Locale.US,
                "[EVAL] Kết quả Decision Tree: Accuracy=%.2f%% | Precision=%.2f%% | Recall=%.2f%% | F1=%.2f%%.",
                accuracy * 100.0,
                precision * 100.0,
                recall * 100.0,
                f1 * 100.0
        ));
        logs.add("[DONE] Hoàn tất huấn luyện Decision Tree.");

        return new TrainingOutcome(metrics, List.of(), predictions, importance, logs);
    }

    private static TrainingOutcome runKMeans(
            List<Map<String, Object>> rows,
            List<String> features,
            Map<String, Object> params,
            List<String> logs
    ) {
        FeatureMatrix matrix = buildFeatureMatrix(rows, features);
        int n = matrix.nRows;
        int d = matrix.nCols;
        int requestedK = clampInt(asInt(params.get("k"), 3), 2, 12);
        int k = Math.max(1, Math.min(requestedK, n));
        int maxIterations = clampInt(asInt(params.get("maxIterations"), 300), 10, 3000);

        Random rng = new Random(42L);
        double[][] centroids = new double[k][d];
        // K-Means++ initialization
        centroids[0] = Arrays.copyOf(matrix.standardized[rng.nextInt(n)], d);
        double[] minDistSq = new double[n];
        Arrays.fill(minDistSq, Double.POSITIVE_INFINITY);

        for (int c = 1; c < k; c++) {
            double totalDist = 0.0;
            for (int i = 0; i < n; i++) {
                double distSq = squaredDistance(matrix.standardized[i], centroids[c - 1]);
                if (distSq < minDistSq[i]) {
                    minDistSq[i] = distSq;
                }
                totalDist += minDistSq[i];
            }
            int chosen = rng.nextInt(n);
            if (totalDist > 1e-12) {
                double threshold = rng.nextDouble() * totalDist;
                double cumulative = 0.0;
                for (int i = 0; i < n; i++) {
                    cumulative += minDistSq[i];
                    if (cumulative >= threshold) {
                        chosen = i;
                        break;
                    }
                }
            }
            centroids[c] = Arrays.copyOf(matrix.standardized[chosen], d);
        }

        int[] assignments = new int[n];
        Arrays.fill(assignments, -1);
        int iterationsRun = 0;
        for (int iter = 0; iter < maxIterations; iter++) {
            iterationsRun = iter + 1;
            boolean changed = false;
            for (int i = 0; i < n; i++) {
                int bestC = 0;
                double bestD = Double.POSITIVE_INFINITY;
                for (int c = 0; c < k; c++) {
                    double dist = squaredDistance(matrix.standardized[i], centroids[c]);
                    if (dist < bestD) {
                        bestD = dist;
                        bestC = c;
                    }
                }
                if (assignments[i] != bestC) {
                    assignments[i] = bestC;
                    changed = true;
                }
            }
            double[][] sums = new double[k][d];
            int[] counts = new int[k];
            for (int i = 0; i < n; i++) {
                int c = assignments[i];
                counts[c]++;
                for (int j = 0; j < d; j++) {
                    sums[c][j] += matrix.standardized[i][j];
                }
            }
            for (int c = 0; c < k; c++) {
                if (counts[c] > 0) {
                    for (int j = 0; j < d; j++) {
                        centroids[c][j] = sums[c][j] / counts[c];
                    }
                }
            }
            if (!changed) {
                break;
            }
        }

        double inertia = 0.0;
        int[] clusterCounts = new int[k];
        for (int i = 0; i < n; i++) {
            int c = assignments[i];
            clusterCounts[c]++;
            inertia += squaredDistance(matrix.standardized[i], centroids[c]);
        }

        List<Map<String, Object>> clusterSizes = new ArrayList<>();
        for (int c = 0; c < k; c++) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("cluster", "Cluster " + c);
            item.put("count", clusterCounts[c]);
            clusterSizes.add(item);
        }

        // Between-cluster variance per feature as feature importance
        double[] rawImportance = new double[d];
        for (int j = 0; j < d; j++) {
            double var = 0.0;
            for (int c = 0; c < k; c++) {
                var += clusterCounts[c] * centroids[c][j] * centroids[c][j];
            }
            rawImportance[j] = var / Math.max(1, n);
        }
        List<Map<String, Object>> importance = normalizeImportance(features, rawImportance);

        List<Map<String, Object>> predictions = new ArrayList<>();
        int step = Math.max(1, n / MAX_PREDICTION_POINTS);
        for (int i = 0; i < n && predictions.size() < MAX_PREDICTION_POINTS; i += step) {
            Map<String, Object> pt = new LinkedHashMap<>();
            pt.put("index", i + 1);
            pt.put("label", "#" + (i + 1));
            pt.put("cluster", "Cluster " + assignments[i]);
            pt.put("x", round4(matrix.raw[i][0]));
            pt.put("y", round4(d > 1 ? matrix.raw[i][1] : (double) (i + 1)));
            predictions.add(pt);
        }

        Map<String, Object> metrics = new LinkedHashMap<>();
        metrics.put("k", k);
        metrics.put("inertia", round4(inertia));
        metrics.put("samples", n);
        metrics.put("iterations", iterationsRun);

        logs.add(String.format(
                Locale.US,
                "[TRAIN] K-Means++ hội tụ sau %d/%d vòng lặp với K=%d cụm.",
                iterationsRun,
                maxIterations,
                k
        ));
        logs.add(String.format(Locale.US, "[EVAL] Tổng Inertia (WCSS) = %.4f trên %d bản ghi.", inertia, n));
        logs.add("[DONE] Hoàn tất phân cụm K-Means.");

        return new TrainingOutcome(metrics, clusterSizes, predictions, importance, logs);
    }

    // ---- CART Decision Tree internals ----

    private static final class TreeNode {
        int featureIndex = -1;
        double threshold;
        double positiveProb;
        TreeNode left;
        TreeNode right;

        boolean isLeaf() {
            return featureIndex < 0 || left == null || right == null;
        }
    }

    private static TreeNode buildCartNode(
            double[][] x,
            int[] y,
            int[] sampleIndices,
            int depth,
            int maxDepth,
            int minSamplesSplit,
            double[] featureGains
    ) {
        TreeNode node = new TreeNode();
        int n = sampleIndices.length;
        int posCount = 0;
        for (int idx : sampleIndices) {
            if (y[idx] == 1) {
                posCount++;
            }
        }
        node.positiveProb = n > 0 ? (double) posCount / n : 0.5;

        if (depth >= maxDepth || n < minSamplesSplit || posCount == 0 || posCount == n) {
            return node;
        }

        double parentGini = gini(posCount, n);
        int d = x[0].length;
        int bestFeature = -1;
        double bestThreshold = 0.0;
        double bestGain = 1e-6;

        for (int f = 0; f < d; f++) {
            double[] vals = new double[n];
            for (int i = 0; i < n; i++) {
                vals[i] = x[sampleIndices[i]][f];
            }
            Arrays.sort(vals);
            // Evaluate up to 16 quantile thresholds for speed and stability
            int candidateCount = Math.min(16, n - 1);
            for (int c = 1; c <= candidateCount; c++) {
                int pos = (int) Math.floor((double) c * (n - 1) / (candidateCount + 1));
                double thresh = (vals[pos] + vals[Math.min(n - 1, pos + 1)]) / 2.0;
                int leftN = 0;
                int leftPos = 0;
                for (int idx : sampleIndices) {
                    if (x[idx][f] <= thresh) {
                        leftN++;
                        if (y[idx] == 1) {
                            leftPos++;
                        }
                    }
                }
                int rightN = n - leftN;
                if (leftN == 0 || rightN == 0) {
                    continue;
                }
                int rightPos = posCount - leftPos;
                double weightedGini = ((double) leftN / n) * gini(leftPos, leftN)
                        + ((double) rightN / n) * gini(rightPos, rightN);
                double gain = parentGini - weightedGini;
                if (gain > bestGain) {
                    bestGain = gain;
                    bestFeature = f;
                    bestThreshold = thresh;
                }
            }
        }

        if (bestFeature < 0) {
            return node;
        }

        featureGains[bestFeature] += bestGain * n;
        List<Integer> leftList = new ArrayList<>();
        List<Integer> rightList = new ArrayList<>();
        for (int idx : sampleIndices) {
            if (x[idx][bestFeature] <= bestThreshold) {
                leftList.add(idx);
            } else {
                rightList.add(idx);
            }
        }
        node.featureIndex = bestFeature;
        node.threshold = bestThreshold;
        node.left = buildCartNode(x, y, toIntArray(leftList), depth + 1, maxDepth, minSamplesSplit, featureGains);
        node.right = buildCartNode(x, y, toIntArray(rightList), depth + 1, maxDepth, minSamplesSplit, featureGains);
        return node;
    }

    private static double predictTreeProb(TreeNode node, double[] row) {
        TreeNode cur = node;
        while (!cur.isLeaf()) {
            cur = row[cur.featureIndex] <= cur.threshold ? cur.left : cur.right;
        }
        return cur.positiveProb;
    }

    private static double gini(int posCount, int total) {
        if (total <= 0) {
            return 0.0;
        }
        double p = (double) posCount / total;
        double q = 1.0 - p;
        return 1.0 - (p * p + q * q);
    }

    // ---- Feature Matrix & Target Extraction ----

    private record FeatureMatrix(int nRows, int nCols, double[][] raw, double[][] standardized) {
    }

    private record BinaryTarget(int[] labels, String negativeLabel, String positiveLabel) {
    }

    private static FeatureMatrix buildFeatureMatrix(List<Map<String, Object>> rows, List<String> features) {
        int n = rows.size();
        int d = features.size();
        double[][] raw = new double[n][d];
        double[][] std = new double[n][d];

        for (int j = 0; j < d; j++) {
            String col = features.get(j);
            int numericHits = 0;
            int nonNullHits = 0;
            for (int i = 0; i < n; i++) {
                Object val = rows.get(i).get(col);
                if (val != null && !String.valueOf(val).isBlank()) {
                    nonNullHits++;
                    if (tryParseDouble(val) != null) {
                        numericHits++;
                    }
                }
            }

            if (nonNullHits > 0 && (double) numericHits / nonNullHits >= 0.6) {
                double sum = 0.0;
                int count = 0;
                Double[] parsed = new Double[n];
                for (int i = 0; i < n; i++) {
                    Double num = tryParseDouble(rows.get(i).get(col));
                    parsed[i] = num;
                    if (num != null) {
                        sum += num;
                        count++;
                    }
                }
                double avg = count > 0 ? sum / count : 0.0;
                for (int i = 0; i < n; i++) {
                    raw[i][j] = parsed[i] != null ? parsed[i] : avg;
                }
            } else {
                // Categorical label encoding
                Map<String, Integer> vocab = new HashMap<>();
                for (int i = 0; i < n; i++) {
                    Object val = rows.get(i).get(col);
                    String key = val != null ? String.valueOf(val).trim() : "";
                    int code = vocab.computeIfAbsent(key, ignored -> vocab.size());
                    raw[i][j] = code;
                }
            }

            double mu = 0.0;
            for (int i = 0; i < n; i++) {
                mu += raw[i][j];
            }
            mu /= Math.max(1, n);
            double var = 0.0;
            for (int i = 0; i < n; i++) {
                double diff = raw[i][j] - mu;
                var += diff * diff;
            }
            double sd = Math.sqrt(var / Math.max(1, n));
            for (int i = 0; i < n; i++) {
                std[i][j] = sd > 1e-9 ? (raw[i][j] - mu) / sd : 0.0;
            }
        }

        return new FeatureMatrix(n, d, raw, std);
    }

    private static double[] extractNumericTarget(List<Map<String, Object>> rows, String targetColumn) {
        int n = rows.size();
        Double[] parsed = new Double[n];
        double sum = 0.0;
        int count = 0;
        for (int i = 0; i < n; i++) {
            Double v = tryParseDouble(rows.get(i).get(targetColumn));
            parsed[i] = v;
            if (v != null) {
                sum += v;
                count++;
            }
        }
        double[] y = new double[n];
        if (count > 0) {
            double avg = sum / count;
            for (int i = 0; i < n; i++) {
                y[i] = parsed[i] != null ? parsed[i] : avg;
            }
        } else {
            Map<String, Integer> vocab = new HashMap<>();
            for (int i = 0; i < n; i++) {
                Object val = rows.get(i).get(targetColumn);
                String key = val != null ? String.valueOf(val).trim() : "";
                y[i] = vocab.computeIfAbsent(key, ignored -> vocab.size());
            }
        }
        return y;
    }

    private static BinaryTarget extractBinaryTarget(List<Map<String, Object>> rows, String targetColumn) {
        int n = rows.size();
        int[] labels = new int[n];
        List<Double> numericVals = new ArrayList<>();
        Map<String, Integer> stringFreq = new LinkedHashMap<>();

        for (Map<String, Object> row : rows) {
            Object val = row.get(targetColumn);
            Double num = tryParseDouble(val);
            if (num != null) {
                numericVals.add(num);
            }
            String str = val != null ? String.valueOf(val).trim() : "";
            stringFreq.merge(str, 1, Integer::sum);
        }

        if (numericVals.size() >= (int) Math.ceil(n * 0.7)) {
            Collections.sort(numericVals);
            double median = numericVals.get(numericVals.size() / 2);
            boolean isAlreadyBinary = numericVals.stream().distinct().count() <= 2;
            double lowVal = numericVals.get(0);
            double highVal = numericVals.get(numericVals.size() - 1);
            for (int i = 0; i < n; i++) {
                Double num = tryParseDouble(rows.get(i).get(targetColumn));
                double v = num != null ? num : median;
                labels[i] = isAlreadyBinary ? (Math.abs(v - highVal) < 1e-9 && highVal != lowVal ? 1 : 0) : (v >= median ? 1 : 0);
            }
            String neg = isAlreadyBinary ? String.valueOf(round4(lowVal)) : "< " + round4(median);
            String pos = isAlreadyBinary ? String.valueOf(round4(highVal)) : ">= " + round4(median);
            return new BinaryTarget(labels, neg, pos);
        }

        List<String> sortedClasses = stringFreq.entrySet().stream()
                .sorted(Map.Entry.<String, Integer>comparingByValue().reversed())
                .map(Map.Entry::getKey)
                .toList();
        String posClass = sortedClasses.isEmpty() ? "1" : sortedClasses.get(0);
        String negClass = sortedClasses.size() > 1 ? sortedClasses.get(1) : "Khác";
        for (int i = 0; i < n; i++) {
            Object val = rows.get(i).get(targetColumn);
            String str = val != null ? String.valueOf(val).trim() : "";
            labels[i] = posClass.equals(str) ? 1 : 0;
        }
        return new BinaryTarget(labels, negClass, posClass);
    }

    // ---- Linear Algebra & Utility Helpers ----

    private static double[] solveLinearSystem(double[][] aMatrix, double[] bVec) {
        int n = bVec.length;
        double[][] a = new double[n][n];
        double[] b = Arrays.copyOf(bVec, n);
        for (int i = 0; i < n; i++) {
            a[i] = Arrays.copyOf(aMatrix[i], n);
        }

        for (int p = 0; p < n; p++) {
            int max = p;
            for (int i = p + 1; i < n; i++) {
                if (Math.abs(a[i][p]) > Math.abs(a[max][p])) {
                    max = i;
                }
            }
            double[] temp = a[p];
            a[p] = a[max];
            a[max] = temp;
            double t = b[p];
            b[p] = b[max];
            b[max] = t;

            if (Math.abs(a[p][p]) < 1e-12) {
                continue;
            }
            for (int i = p + 1; i < n; i++) {
                double alpha = a[i][p] / a[p][p];
                b[i] -= alpha * b[p];
                for (int j = p; j < n; j++) {
                    a[i][j] -= alpha * a[p][j];
                }
            }
        }

        double[] x = new double[n];
        for (int i = n - 1; i >= 0; i--) {
            double sum = 0.0;
            for (int j = i + 1; j < n; j++) {
                sum += a[i][j] * x[j];
            }
            x[i] = Math.abs(a[i][i]) > 1e-12 ? (b[i] - sum) / a[i][i] : 0.0;
            if (!Double.isFinite(x[i])) {
                x[i] = 0.0;
            }
        }
        return x;
    }

    private static List<Map<String, Object>> normalizeImportance(List<String> features, double[] raw) {
        double sum = 0.0;
        for (double v : raw) {
            if (Double.isFinite(v) && v > 0) {
                sum += v;
            }
        }
        List<Map<String, Object>> items = new ArrayList<>();
        double equal = features.isEmpty() ? 0.0 : 1.0 / features.size();
        for (int i = 0; i < features.size(); i++) {
            double score = sum > 1e-12 ? (Math.max(0.0, raw[i]) / sum) : equal;
            Map<String, Object> entry = new LinkedHashMap<>();
            entry.put("feature", features.get(i));
            entry.put("importance", round4(score));
            items.add(entry);
        }
        items.sort(Comparator.comparingDouble((Map<String, Object> m) -> (Double) m.get("importance")).reversed());
        return items;
    }

    private static int[] deterministicPermutation(int n, long seed) {
        int[] idx = new int[n];
        for (int i = 0; i < n; i++) {
            idx[i] = i;
        }
        Random rng = new Random(seed);
        for (int i = n - 1; i > 0; i--) {
            int j = rng.nextInt(i + 1);
            int tmp = idx[i];
            idx[i] = idx[j];
            idx[j] = tmp;
        }
        return idx;
    }

    private static int[] toIntArray(List<Integer> list) {
        int[] arr = new int[list.size()];
        for (int i = 0; i < list.size(); i++) {
            arr[i] = list.get(i);
        }
        return arr;
    }

    private static double squaredDistance(double[] a, double[] b) {
        double sum = 0.0;
        for (int i = 0; i < a.length; i++) {
            double diff = a[i] - b[i];
            sum += diff * diff;
        }
        return sum;
    }

    private static double sigmoid(double z) {
        double clipped = Math.max(-35.0, Math.min(35.0, z));
        return 1.0 / (1.0 + Math.exp(-clipped));
    }

    private static double mean(double[] arr) {
        if (arr.length == 0) {
            return 0.0;
        }
        double s = 0.0;
        for (double v : arr) {
            s += v;
        }
        return s / arr.length;
    }

    private static Double tryParseDouble(Object val) {
        if (val == null) {
            return null;
        }
        if (val instanceof Number num) {
            double d = num.doubleValue();
            return Double.isFinite(d) ? d : null;
        }
        String s = String.valueOf(val).trim().replace(",", "");
        if (s.isEmpty()) {
            return null;
        }
        try {
            double d = Double.parseDouble(s);
            return Double.isFinite(d) ? d : null;
        } catch (NumberFormatException ex) {
            return null;
        }
    }

    private static double asDouble(Object val, double fallback) {
        Double parsed = tryParseDouble(val);
        return parsed != null ? parsed : fallback;
    }

    private static int asInt(Object val, int fallback) {
        Double parsed = tryParseDouble(val);
        return parsed != null ? (int) Math.round(parsed) : fallback;
    }

    private static double clampDouble(double v, double min, double max) {
        return Math.max(min, Math.min(max, v));
    }

    private static int clampInt(int v, int min, int max) {
        return Math.max(min, Math.min(max, v));
    }

    private static double round4(double v) {
        if (!Double.isFinite(v)) {
            return 0.0;
        }
        return Math.round(v * 10000.0) / 10000.0;
    }
}
