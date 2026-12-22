import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from sklearn.linear_model import LinearRegression

# Three Yaba flats from the lesson: size in m², price in ₦ millions.
sizes = np.array([60.0, 80.0, 100.0])
prices = np.array([30.0, 38.0, 49.0])

# 1. The model: prediction = theta0 + theta1 × size.
def predict(theta, size):
    return theta[0] + theta[1] * size

# The cost: the mean of the squared errors (MSE).
def mse(theta, sizes, prices):
    return np.mean((predict(theta, sizes) - prices) ** 2)

print("prediction for 100 m²:", predict((1, 0.475), 100))
print("MSE of the lesson's line:", mse((1, 0.475), sizes, prices))

# 2. The Normal Equation: theta = inv(XbᵀXb) · Xbᵀ · y
Xb = np.c_[np.ones(3), sizes]
THETA_3 = np.linalg.inv(Xb.T @ Xb) @ Xb.T @ prices
print("THETA_3:", THETA_3)

# 3. Every Yaba flat in the housing data that has a size.
df = pd.read_csv("lagos_housing.csv")
flats = df[(df["area"] == "Yaba") & (df["property_type"] == "flat")].dropna(subset=["size_sqm"])
X = flats[["size_sqm"]].to_numpy()
y = flats["price_m"].to_numpy()
Xb_all = np.c_[np.ones(len(X)), X]
THETA = np.linalg.inv(Xb_all.T @ Xb_all) @ Xb_all.T @ y
lin_reg = LinearRegression().fit(X, y)
PRICE_100 = THETA @ [1, 100]
RMSE = np.sqrt(np.mean((Xb_all @ THETA - y) ** 2))
print(len(flats), "flats; THETA:", THETA, "sklearn:", lin_reg.intercept_, lin_reg.coef_)
print("100 m²: ₦", round(PRICE_100, 2), "m; RMSE ₦", round(RMSE, 2), "m")

# 4. Two features: size AND building age.
X2 = flats[["size_sqm", "building_age"]].to_numpy()
X2b = np.c_[np.ones(len(X2)), X2]
THETA_2 = np.linalg.inv(X2b.T @ X2b) @ X2b.T @ y
RMSE_2 = np.sqrt(np.mean((X2b @ THETA_2 - y) ** 2))
print("THETA_2:", THETA_2, "RMSE_2:", RMSE_2)

# Draw it: the flats and your line.
plt.scatter(X[:, 0], y, s=10, label="Yaba flats")
line_x = np.array([50, 200])
plt.plot(line_x, THETA[0] + THETA[1] * line_x, "r-", label="Normal Equation")
plt.xlabel("Size (m²)"); plt.ylabel("Price (₦m)"); plt.legend(); plt.show()
