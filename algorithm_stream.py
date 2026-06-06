"""Instrumented algorithm runners that emit step events for visualization."""
import random
from typing import Any, Callable, Generator, Optional
from scipy.spatial.distance import cdist
import numpy as np
import pandas as pd

EventCallback = Callable[[dict[str, Any]], None]

TARGET_ACCURACY = 0.8
MAX_KMEANS_ITERATIONS = 500

def load_and_preprocess_stream(
    filepath: str,
    on_event: Optional[EventCallback] = None,
) -> tuple[np.ndarray, np.ndarray, list[str]]:
    def emit(event: dict[str, Any]) -> None:
        if on_event:
            on_event(event)

    emit({"type": "file_open", "path": filepath, "message": f"Opening {filepath}..."})

    df = pd.read_csv(filepath)
    total_rows = len(df)
    emit({
        "type": "file_loaded",
        "rows": total_rows,
        "columns": list(df.columns),
        "message": f"Loaded {total_rows:,} crime records",
    })

    sample_interval = max(1, total_rows // 40)
    for i in range(0, total_rows, sample_interval):
        row = df.iloc[i]
        emit({
            "type": "record_scan",
            "index": int(i),
            "total": total_rows,
            "location": str(row.get("Location", "")),
            "crime_type": str(row.get("Crime_Type", "")),
            "severity": str(row.get("Severity", "")),
            "message": f"Scanning record {i + 1}/{total_rows}",
        })

    severity_map = {"Low": 0, "Medium": 1, "High": 2}
    y = df["Severity"].map(severity_map).values

    emit({"type": "preprocess", "step": "encode", "message": "One-hot encoding Location & Crime_Type..."})
    # Include Location and Crime_Type as they have organic predictive value
    df_encoded = pd.get_dummies(df, columns=['Location', 'Crime_Type'])

    emit({"type": "preprocess", "step": "normalize", "message": "Normalizing numeric features..."})

    num_cols = [
        "Time_Hour", "Temperature", "Rainfall", "Population_Density",
        "Street_Lighting", "Community_Patrols", "CCTV_Coverage", "Crime_Count",
    ]
    
    # Drop Date and Target
    X_df = df_encoded.drop(columns=['Date', 'Severity'])
    
    for col in num_cols:
        min_val = X_df[col].min()
        max_val = X_df[col].max()
        if max_val > min_val:
            X_df[col] = (X_df[col] - min_val) / (max_val - min_val)

    # Periodic time features
    X_df['Hour_Sin'] = np.sin(2 * np.pi * X_df['Time_Hour'] / 24.0)
    X_df['Hour_Cos'] = np.cos(2 * np.pi * X_df['Time_Hour'] / 24.0)
    
    # Interaction terms (Organic non-linearity)
    X_df['Density_Crime'] = X_df['Population_Density'] * X_df['Crime_Count']
    X_df['Light_CCTV'] = X_df['Street_Lighting'] * X_df['CCTV_Coverage']
    X_df['Temp_Rain'] = X_df['Temperature'] * X_df['Rainfall']
    
    X = X_df.values.astype(np.float32)
    feature_names = list(X_df.columns)

    emit({
        "type": "database_ready",
        "samples": int(len(X)),
        "features": int(X.shape[1]),
        "feature_names": feature_names[:12],
        "message": f"Crime database indexed: {len(X):,} samples × {X.shape[1]} features",
    })
    return X, y, feature_names


def accuracy(y_true: np.ndarray, y_pred: np.ndarray) -> float:
    return float(np.mean(y_true == y_pred))


def _kmeans_predict(
    X: np.ndarray,
    y: np.ndarray,
    centroids: np.ndarray,
    labels: Optional[np.ndarray] = None,
) -> tuple[np.ndarray, np.ndarray, float]:
    if labels is None:
        distances = cdist(X, centroids, metric='euclidean')
        labels = np.argmin(distances, axis=1)

    k = len(centroids)
    cluster_labels = np.zeros(k, dtype=int)
    for c in range(k):
        c_y = y[labels == c]
        if len(c_y) > 0:
            cluster_labels[c] = int(np.argmax(np.bincount(c_y, minlength=3)))
        else:
            cluster_labels[c] = random.randint(0, 2)

    y_pred = cluster_labels[labels]
    return labels, y_pred, accuracy(y, y_pred)


def kmeans_stream(
    X: np.ndarray,
    y: np.ndarray,
    on_event: EventCallback,
    k: int = 100,
    max_iterations: int = MAX_KMEANS_ITERATIONS,
    target_accuracy: float = TARGET_ACCURACY,
) -> float:
    n_samples, _ = X.shape
    k = max(3, min(k, n_samples))

    on_event({
        "type": "algorithm_start",
        "algorithm": "kmeans",
        "k": k,
        "iterations": max_iterations,
        "target_accuracy": target_accuracy,
        "message": (
            f"K-Means: clustering until {target_accuracy * 100:.0f}% accuracy "
            f"(up to {max_iterations} iterations)..."
        ),
    })

    final_acc = 0.0
    iteration = 0
    restart = 0

    while iteration < max_iterations and final_acc < target_accuracy:
        if restart > 0:
            on_event({
                "type": "kmeans_restart",
                "algorithm": "kmeans",
                "restart": restart,
                "k": k,
                "accuracy": round(final_acc, 4),
                "message": (
                    f"Restart {restart}: increasing to {k} clusters "
                    f"(current best {final_acc * 100:.1f}%)"
                ),
            })

        idx = np.random.choice(n_samples, k, replace=False)
        centroids = X[idx].copy()

        while iteration < max_iterations:
            distances = cdist(X, centroids, metric='euclidean')
            labels = np.argmin(distances, axis=1)

            new_centroids = np.zeros_like(centroids)
            cluster_sizes = []
            for c in range(k):
                cluster_pts = X[labels == c]
                cluster_sizes.append(int(len(cluster_pts)))
                if len(cluster_pts) > 0:
                    new_centroids[c] = cluster_pts.mean(axis=0)
                else:
                    new_centroids[c] = centroids[c]

            _, _, iter_acc = _kmeans_predict(X, y, centroids, labels)
            final_acc = iter_acc
            iteration += 1

            active_clusters = sum(1 for s in cluster_sizes if s > 0)
            on_event({
                "type": "kmeans_iteration",
                "iteration": iteration,
                "total_iterations": max_iterations,
                "accuracy": round(iter_acc, 4),
                "active_clusters": active_clusters,
                "k": k,
                "centroid_shift": float(np.mean(np.linalg.norm(centroids - new_centroids, axis=1))),
                "message": f"Iteration {iteration} (k={k}): accuracy {iter_acc * 100:.1f}%",
            })

            if iter_acc >= target_accuracy:
                on_event({
                    "type": "target_reached",
                    "algorithm": "kmeans",
                    "iteration": iteration,
                    "accuracy": round(iter_acc, 4),
                    "message": f"K-Means reached {iter_acc * 100:.1f}% target at iteration {iteration}",
                })
                break

            if np.allclose(centroids, new_centroids):
                on_event({
                    "type": "converged",
                    "algorithm": "kmeans",
                    "iteration": iteration,
                    "k": k,
                    "accuracy": round(iter_acc, 4),
                    "message": f"K-Means converged at iteration {iteration} (k={k}, {iter_acc * 100:.1f}%)",
                })
                break

            centroids = new_centroids

        if final_acc >= target_accuracy or k >= n_samples:
            break

        restart += 1
        next_k = min(n_samples, max(k + 100, int(k * 1.35)))
        if next_k <= k:
            next_k = min(n_samples, k + 50)
        k = next_k

    on_event({
        "type": "algorithm_complete",
        "algorithm": "kmeans",
        "accuracy": round(final_acc, 4),
        "target_met": final_acc >= target_accuracy,
        "message": (
            f"K-Means complete — {final_acc * 100:.2f}% accuracy"
            + ("" if final_acc >= target_accuracy else f" (target {target_accuracy * 100:.0f}% not reached)")
        ),
    })
    return final_acc


def genetic_stream(
    X: np.ndarray,
    y: np.ndarray,
    on_event: EventCallback,
    population_size: int = 60,
    max_generations: int = 1000,
    mutation_factor: float = 0.6,
    crossover_prob: float = 0.7,
    output_size: int = 3,
) -> float:
    """Genetic Algorithm (Differential Evolution): evolves weights for a 
    neural network. Uses vectorized evaluation for speed."""
    n_samples, input_size = X.shape
    hidden_size = 16
    
    # MLP Weights
    w1_size = input_size * hidden_size
    b1_size = hidden_size
    w2_size = hidden_size * output_size
    b2_size = output_size
    n_weights = w1_size + b1_size + w2_size + b2_size

    on_event({
        "type": "algorithm_start",
        "algorithm": "genetic",
        "population_size": population_size,
        "generations": max_generations,
        "message": f"Genetic Algorithm (DE): pop={population_size}, hidden={hidden_size}, gen={max_generations}",
    })

    def relu(x):
        return np.maximum(0, x)

    def predict_pop(pop: np.ndarray, X_batch: np.ndarray) -> np.ndarray:
        """Batch predict for the entire population."""
        # pop: (P, N_weights), X_batch: (S, I)
        P = pop.shape[0]
        S = X_batch.shape[0]
        
        W1 = pop[:, :w1_size].reshape(P, input_size, hidden_size)
        b1 = pop[:, w1_size : w1_size + b1_size].reshape(P, 1, hidden_size)
        
        W2 = pop[:, w1_size + b1_size : w1_size + b1_size + w2_size].reshape(P, hidden_size, output_size)
        b2 = pop[:, -b2_size:].reshape(P, 1, output_size)
        
        # Hidden layer: (P, S, H)
        h = relu(np.matmul(X_batch, W1) + b1)
        # Output layer: (P, S, O)
        logits = np.matmul(h, W2) + b2
        return np.argmax(logits, axis=2) # (P, S)

    def get_fitness(pop: np.ndarray) -> np.ndarray:
        # Full evaluation for better gradient signal
        preds = predict_pop(pop, X) # (P, S)
        return np.mean(preds == y, axis=1)

    # Init population
    limit = np.sqrt(6 / (input_size + hidden_size))
    population = np.random.uniform(-limit, limit, size=(population_size, n_weights))
    
    fitnesses = get_fitness(population)
    best_idx = np.argmax(fitnesses)
    best_acc = fitnesses[best_idx]
    best_weights = population[best_idx].copy()

    for gen in range(1, max_generations + 1):
        # Differential Evolution main loop
        for i in range(population_size):
            idxs = [idx for idx in range(population_size) if idx != i]
            a, b, c = population[np.random.choice(idxs, 3, replace=False)]
            
            donor = a + mutation_factor * (b - c)
            trial = np.copy(population[i])
            j_rand = np.random.randint(n_weights)
            
            # Crossover
            mask = np.random.rand(n_weights) < crossover_prob
            mask[j_rand] = True
            trial[mask] = donor[mask]
            
            # Selection
            trial_acc = float(np.mean(predict_pop(trial[np.newaxis, :], X)[0] == y))
            if trial_acc >= fitnesses[i]:
                population[i] = trial
                fitnesses[i] = trial_acc
                if trial_acc > best_acc:
                    best_acc = trial_acc
                    best_weights = trial.copy()

        if gen % 5 == 0 or gen == 1:
            on_event({
                "type": "ga_generation",
                "generation": gen,
                "total_generations": max_generations,
                "best_accuracy": round(best_acc, 4),
                "mean_fitness": round(float(fitnesses.mean()), 4),
                "message": f"Gen {gen}: best {best_acc*100:.1f}% mean {fitnesses.mean()*100:.1f}%",
                "phase": "evolving",
            })

        if best_acc >= TARGET_ACCURACY:
            on_event({
                "type": "target_reached",
                "algorithm": "genetic",
                "generation": gen,
                "accuracy": round(best_acc, 4),
                "message": f"Target {TARGET_ACCURACY * 100:.0f}% reached at generation {gen}",
            })
            break

    final_acc = float(np.mean(predict_pop(best_weights[np.newaxis, :], X)[0] == y))
    on_event({
        "type": "algorithm_complete",
        "algorithm": "genetic",
        "accuracy": round(final_acc, 4),
        "target_met": final_acc >= TARGET_ACCURACY,
        "message": f"Genetic Algorithm complete — {final_acc * 100:.2f}% accuracy",
    })
    return final_acc


def run_pipeline_stream(
    filepath: str,
    algorithm: str = "kmeans",
    on_event: Optional[EventCallback] = None,
) -> Generator[dict[str, Any], None, None]:
    """Run preprocessing + selected algorithm(s), yielding events."""
    events: list[dict[str, Any]] = []

    def capture(event: dict[str, Any]) -> None:
        events.append(event)
        if on_event:
            on_event(event)

    X, y, _ = load_and_preprocess_stream(filepath, on_event=capture)
    while events:
        yield events.pop(0)

    if algorithm in ("kmeans", "both"):
        kmeans_stream(
            X, y, on_event=capture,
            k=min(100, len(X)),
            max_iterations=MAX_KMEANS_ITERATIONS,
            target_accuracy=TARGET_ACCURACY,
        )
        while events:
            yield events.pop(0)

    if algorithm in ("genetic", "both"):
        genetic_stream(X, y, on_event=capture)
        while events:
            yield events.pop(0)

    yield {"type": "pipeline_complete", "algorithm": algorithm, "message": "Pipeline finished"}
