import numpy as np
import matplotlib.pyplot as plt
from sklearn.linear_model import LinearRegression
from sklearn.preprocessing import PolynomialFeatures, StandardScaler
from sklearn.pipeline import make_pipeline
from sklearn.model_selection import train_test_split
from sklearn.metrics import root_mean_squared_error

# 100 half-hour slots from many evenings. X = hours after 4 pm (0 to 7), y = sticks sold in the slot.
rng = np.random.default_rng(42)
m = 100
X = 7 * rng.random((m, 1))
y = 40 + 30 * X[:, 0] - 4 * X[:, 0] ** 2 + rng.normal(0, 8, m)

# 1. A straight line, then a curve (add x² as a second feature).
line = LinearRegression().fit(X, y)
LINE_RMSE = root_mean_squared_error(y, line.predict(X))
X_poly = PolynomialFeatures(degree=2, include_bias=False).fit_transform(X)
quad = LinearRegression().fit(X_poly, y)
QUAD_RMSE = root_mean_squared_error(y, quad.predict(X_poly))
PEAK_HOUR = -quad.coef_[0] / (2 * quad.coef_[1])
print("line RMSE", LINE_RMSE, "| curve", quad.intercept_, quad.coef_, "RMSE", QUAD_RMSE, "peak", PEAK_HOUR)

# 2. Hold out 20 slots, and compare degrees 1, 2 and 10 on both sides.
X_train, X_val, y_train, y_val = train_test_split(X, y, test_size=0.2, random_state=42)
def poly_model(degree):
    return make_pipeline(PolynomialFeatures(degree=degree, include_bias=False), StandardScaler(), LinearRegression())

SCORES = {}
for d in (1, 2, 10):
    model = poly_model(d).fit(X_train, y_train)
    SCORES[d] = (root_mean_squared_error(y_train, model.predict(X_train)), root_mean_squared_error(y_val, model.predict(X_val)))
    print("degree", d, "train / validation RMSE:", SCORES[d])

small = poly_model(10).fit(X_train[:15], y_train[:15])
SMALL_10 = (root_mean_squared_error(y_train[:15], small.predict(X_train[:15])), root_mean_squared_error(y_val, small.predict(X_val)))
print("degree 10 on 15 slots:", SMALL_10)

# 3. Learning curves.
def learning_curves(model):
    train_errors, val_errors = [], []
    for k in range(1, len(X_train) + 1):
        model.fit(X_train[:k], y_train[:k])
        train_errors.append(root_mean_squared_error(y_train[:k], model.predict(X_train[:k])))
        val_errors.append(root_mean_squared_error(y_val, model.predict(X_val)))
    return np.array(train_errors), np.array(val_errors)

LINE_TRAIN, LINE_VAL = learning_curves(LinearRegression())
P10_TRAIN, P10_VAL = learning_curves(poly_model(10))

plt.plot(range(1, 81), LINE_TRAIN, "r-+", label="train")
plt.plot(range(1, 81), LINE_VAL, "b-", label="validation")
plt.ylim(0, 40); plt.xlabel("Training slots"); plt.ylabel("RMSE (sticks)"); plt.legend(); plt.show()

# 4. How many features does PolynomialFeatures(degree=3, include_bias=False) make from 2 features?
N_FEATURES = len(PolynomialFeatures(degree=3, include_bias=False).fit(np.zeros((1, 2))).get_feature_names_out())
print(N_FEATURES, "features")
