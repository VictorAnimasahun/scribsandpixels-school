import numpy as np
import pandas as pd
import matplotlib.pyplot as plt

# 1. A one-number bowl: cost(t) = (t - 3)² + 2. Its slope (gradient) is 2 × (t - 3).
def step(t, eta):
    return t - eta * 2 * (t - 3)

def descend(eta, n, t=0.0):
    # Return the list of positions: the start, then after each of n steps.
    path = [t]
    for _ in range(n):
        t = step(t, eta)
        path.append(t)
    return path

print("eta 0.1:", descend(0.1, 3))
print("eta 1.1:", descend(1.1, 3))
t, STEPS_01 = 0.0, 0
while abs(t - 3) >= 0.01:
    t = step(t, 0.1)
    STEPS_01 += 1
print("steps to within 0.01:", STEPS_01)

# 2. The Yaba flats, with size SCALED (standardized): z = (size - mean) / std.
df = pd.read_csv("lagos_housing.csv")
flats = df[(df["area"] == "Yaba") & (df["property_type"] == "flat")].dropna(subset=["size_sqm"])
size = flats["size_sqm"].to_numpy()
y = flats["price_m"].to_numpy()
m = len(y)
z = (size - size.mean()) / size.std()
Xb = np.c_[np.ones(m), z]
THETA_NE = np.linalg.inv(Xb.T @ Xb) @ Xb.T @ y   # the Normal Equation's answer, to compare with

def gradient(theta, X=Xb):
    return 2 / m * X.T @ (X @ theta - y)

FIRST_GRAD = gradient(np.zeros(2))
print("first gradient:", FIRST_GRAD)

theta = np.zeros(2)
for _ in range(1000):
    theta = theta - 0.1 * gradient(theta)
THETA_GD = theta
PER_M2 = THETA_GD[1] / size.std()
print("gradient descent:", THETA_GD, "Normal Equation:", THETA_NE, "per m²:", PER_M2)

# 3. Stop when the slope is flat.
def steps_until_flat(eta, tol=0.001):
    theta = np.zeros(2)
    for i in range(100000):
        g = gradient(theta)
        if np.linalg.norm(g) < tol:
            return i
        theta = theta - eta * g

ITERS_01 = steps_until_flat(0.1)
ITERS_001 = steps_until_flat(0.01)
print("steps until flat:", ITERS_01, ITERS_001)

# 4. Without scaling: the raw sizes in m².
Xr = np.c_[np.ones(m), size]
theta = np.zeros(2)
for _ in range(1000):
    theta = theta - 0.00001 * gradient(theta, Xr)
RAW_SLOW = theta
theta = np.zeros(2)
with np.errstate(all="ignore"):
    for _ in range(1000):
        theta = theta - 0.0001 * gradient(theta, Xr)
RAW_BLOWS_UP = not np.all(np.isfinite(theta))
print("raw, slow:", RAW_SLOW, "raw, eta 0.0001 blows up:", RAW_BLOWS_UP)

# Draw it: the cost after each step for three learning rates.
for eta in (0.01, 0.1, 0.5):
    theta, costs = np.zeros(2), []
    for _ in range(60):
        theta = theta - eta * gradient(theta)
        costs.append(np.mean((Xb @ theta - y) ** 2))
    plt.plot(costs, label=f"eta = {eta}")
plt.yscale("log"); plt.xlabel("Step"); plt.ylabel("MSE"); plt.legend(); plt.show()
