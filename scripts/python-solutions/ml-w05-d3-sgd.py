import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import SGDRegressor

df = pd.read_csv("lagos_housing.csv")
flats = df[(df["area"] == "Yaba") & (df["property_type"] == "flat")].dropna(subset=["size_sqm"])
size = flats["size_sqm"].to_numpy()
y = flats["price_m"].to_numpy()
m = len(y)
z = (size - size.mean()) / size.std()
Xb = np.c_[np.ones(m), z]

def cost(theta):
    return np.mean((Xb @ theta - y) ** 2)

BEST = cost(np.linalg.inv(Xb.T @ Xb) @ Xb.T @ y)   # the lowest cost possible: about 170.57

# 1. Stochastic gradient descent with Géron's learning schedule.
t0, t1 = 5, 50
def learning_schedule(t):
    return t0 / (t + t1)

ETA_FIRST = learning_schedule(0)
ETA_LAST = learning_schedule(50 * m - 1)

rng = np.random.default_rng(42)
theta = np.zeros(2)
epoch_costs = []
for epoch in range(50):
    for i in range(m):
        k = rng.integers(m)                      # one random flat
        xi, yi = Xb[k], y[k]
        gradients = 2 * xi * (xi @ theta - yi)   # the slope from that ONE flat
        theta = theta - learning_schedule(epoch * m + i) * gradients
    epoch_costs.append(cost(theta))
THETA_SGD = theta
COST_SGD = cost(theta)
print("SGD:", THETA_SGD, "cost", COST_SGD, "best", BEST)

# 2. The same job with three batch sizes, a fixed eta of 0.05, 50 epochs each.
def train(batch_size, eta=0.05, epochs=50, seed=42):
    rng = np.random.default_rng(seed)
    theta = np.zeros(2)
    steps = 0
    for epoch in range(epochs):
        idx = rng.permutation(m)
        for s in range(0, m, batch_size):
            b = idx[s:s + batch_size]
            theta = theta - eta * 2 / len(b) * Xb[b].T @ (Xb[b] @ theta - y[b])
            steps += 1
    return theta, steps

theta, STEPS_1 = train(1)
COST_1 = cost(theta)
theta, STEPS_20 = train(20)
COST_20 = cost(theta)
theta, STEPS_ALL = train(m)
COST_ALL = cost(theta)
print("batch 1:", STEPS_1, "steps, cost", COST_1)
print("batch 20:", STEPS_20, "steps, cost", COST_20)
print("batch all:", STEPS_ALL, "steps, cost", COST_ALL)

# 3. scikit-learn does stochastic gradient descent for you.
X_scaled = StandardScaler().fit_transform(flats[["size_sqm"]])
sgd_reg = SGDRegressor(max_iter=1000, tol=1e-3, penalty=None, eta0=0.01, random_state=42).fit(X_scaled, y)
print("SGDRegressor:", sgd_reg.intercept_, sgd_reg.coef_, "epochs:", sgd_reg.n_iter_)

plt.plot(epoch_costs, label="stochastic, with the schedule")
plt.axhline(BEST, color="k", linestyle="--", label="best possible")
plt.xlabel("Epoch"); plt.ylabel("MSE"); plt.legend(); plt.show()
