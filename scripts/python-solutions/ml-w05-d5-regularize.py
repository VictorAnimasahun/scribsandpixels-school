import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from sklearn.linear_model import LinearRegression, Ridge, Lasso, ElasticNet
from sklearn.preprocessing import PolynomialFeatures, StandardScaler
from sklearn.pipeline import make_pipeline
from sklearn.model_selection import train_test_split
from sklearn.metrics import root_mean_squared_error

# 1. The two penalties, by hand.
def ridge_penalty(w, alpha):
    return alpha * 0.5 * np.sum(np.square(w))

def lasso_penalty(w, alpha):
    return alpha * np.sum(np.abs(w))

for w in ((5, 0), (3, 3)):
    print(w, "ridge:", ridge_penalty(w, 1), "lasso:", lasso_penalty(w, 1))

# 2. Yesterday's suya data, and the degree-10 model that overfitted 15 slots.
rng = np.random.default_rng(42)
X = 7 * rng.random((100, 1))
y = 40 + 30 * X[:, 0] - 4 * X[:, 0] ** 2 + rng.normal(0, 8, 100)
X_train, X_val, y_train, y_val = train_test_split(X, y, test_size=0.2, random_state=42)
X15, y15 = X_train[:15], y_train[:15]

def degree10(regressor):
    return make_pipeline(PolynomialFeatures(degree=10, include_bias=False), StandardScaler(), regressor)

plain = degree10(LinearRegression()).fit(X15, y15)
PLAIN_VAL = root_mean_squared_error(y_val, plain.predict(X_val))
RIDGE_VAL = {}
for alpha in (0.01, 1, 100):
    model = degree10(Ridge(alpha=alpha)).fit(X15, y15)
    RIDGE_VAL[alpha] = root_mean_squared_error(y_val, model.predict(X_val))
print("plain:", PLAIN_VAL, "ridge:", RIDGE_VAL)

# 3. Lasso throws out useless features.
df = pd.read_csv("lagos_housing.csv")
flats = df[(df["area"] == "Yaba") & (df["property_type"] == "flat")].dropna(subset=["size_sqm", "bathrooms"]).copy()
flats["serviced_yes"] = (flats["serviced"] == "yes").astype(int)
junk_rng = np.random.default_rng(7)
for k in range(1, 6):
    flats[f"junk{k}"] = junk_rng.normal(size=len(flats))   # pure noise: no link to price at all
COLS = ["size_sqm", "building_age", "bedrooms", "bathrooms", "parking_spaces", "serviced_yes",
        "junk1", "junk2", "junk3", "junk4", "junk5"]
Xf = StandardScaler().fit_transform(flats[COLS])
yf = flats["price_m"].to_numpy()

plain_f = LinearRegression().fit(Xf, yf)
lasso = Lasso(alpha=2.0).fit(Xf, yf)
KEPT = [c for c, w in zip(COLS, lasso.coef_) if w != 0]
JUNK_IN_PLAIN = sum(1 for c, w in zip(COLS, plain_f.coef_) if c.startswith("junk") and w != 0)
print("plain weights:", dict(zip(COLS, plain_f.coef_.round(2))))
print("Lasso keeps:", KEPT)
enet = ElasticNet(alpha=2.0, l1_ratio=0.5).fit(Xf, yf)
ENET_KEPT = [c for c, w in zip(COLS, enet.coef_) if w != 0]
print("Elastic Net keeps:", ENET_KEPT)

# 4. Early stopping, with batch gradient descent written by hand.
poly = make_pipeline(PolynomialFeatures(degree=10, include_bias=False), StandardScaler())
A = np.c_[np.ones(15), poly.fit_transform(X15)]
V = np.c_[np.ones(len(X_val)), poly.transform(X_val)]
theta = np.zeros(A.shape[1])
best_val, BEST_STEP, best_theta = float("inf"), None, None
history = []
for step in range(1, 20001):
    theta = theta - 0.08 * 2 / 15 * A.T @ (A @ theta - y15)
    if step % 100 == 0:
        train_rmse = np.sqrt(np.mean((A @ theta - y15) ** 2))
        val_rmse = np.sqrt(np.mean((V @ theta - y_val) ** 2))
        history.append((step, train_rmse, val_rmse))
        if val_rmse < best_val:
            best_val, BEST_STEP, best_theta = val_rmse, step, theta.copy()
BEST_VAL = best_val
FINAL_TRAIN, FINAL_VAL = history[-1][1], history[-1][2]
print("best step", BEST_STEP, "validation", BEST_VAL, "| at 20,000: train", FINAL_TRAIN, "validation", FINAL_VAL)
print("train at best:", [h for h in history if h[0] == BEST_STEP])

steps, tr, va = zip(*history)
plt.plot(steps, tr, "r--", label="train"); plt.plot(steps, va, "b-", label="validation")
plt.axvline(BEST_STEP, color="k", linestyle=":", label="best model")
plt.xscale("log"); plt.xlabel("Step"); plt.ylabel("RMSE (sticks)"); plt.legend(); plt.show()
