import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.datasets import load_iris, load_digits

# 1. The three formulas, by hand.
def sigmoid(t):
    return 1 / (1 + np.exp(-t))

def one_cost(p, y):
    # The cost of ONE prediction p (the probability of fraud) when the truth is y (1 = fraud, 0 = not).
    return -np.log(p) if y == 1 else -np.log(1 - p)

def softmax(scores):
    e = np.exp(np.asarray(scores, dtype=float))
    return e / e.sum()

print("sigmoid:", sigmoid(0), sigmoid(2), "| costs:", one_cost(0.9, 1), one_cost(0.9, 0), "| softmax:", softmax([2, 1, 0]))

# 2. Logistic regression from scratch on last month's payments.
df = pd.read_csv("naija_transactions.csv")
df["log_amount"] = np.log1p(df["amount_naira"])
df["night"] = (df["hour"] < 5).astype(int)
df["online"] = (df["merchant"] == "online").astype(int)
FEATURES = ["log_amount", "night", "distance_km", "new_device", "foreign", "txns_last_24h", "account_age_days", "online"]
X = df[FEATURES].to_numpy(float)
y = df["is_fraud"].to_numpy()
amount = df["amount_naira"].to_numpy()
X_train, X_test, y_train, y_test, amt_train, amt_test = train_test_split(
    X, y, amount, test_size=0.2, random_state=42, stratify=y)
scaler = StandardScaler().fit(X_train)
A = np.c_[np.ones(len(X_train)), scaler.transform(X_train)]   # x0 = 1 for the bias
T = np.c_[np.ones(len(X_test)), scaler.transform(X_test)]
m = len(y_train)

def log_loss(theta):
    p = sigmoid(A @ theta)
    return -np.mean(y_train * np.log(p) + (1 - y_train) * np.log(1 - p))

theta = np.zeros(A.shape[1])
FIRST_LOSS = log_loss(theta)
losses = []
for step in range(5000):
    gradients = A.T @ (sigmoid(A @ theta) - y_train) / m
    theta = theta - 1.0 * gradients
    losses.append(log_loss(theta))
THETA = theta
FINAL_LOSS = log_loss(theta)
print("log loss: start", FIRST_LOSS, "end", FINAL_LOSS)
print(dict(zip(["bias"] + FEATURES, THETA.round(3))))

sk = LogisticRegression(C=1e6, max_iter=5000).fit(scaler.transform(X_train), y_train)
MAX_DIFF = np.abs(np.r_[sk.intercept_, sk.coef_[0]] - THETA).max()
p_test = sigmoid(T @ THETA)
TEST_AUC = roc_auc_score(y_test, p_test)
TOP_FEATURE = FEATURES[int(np.argmax(np.abs(THETA[1:])))]
print("largest gap to scikit-learn:", MAX_DIFF, "| test ROC AUC:", TEST_AUC, "| strongest feature:", TOP_FEATURE)

# 3. The threshold, chosen by money on the TRAINING payments, then tested once.
FALSE_ALARM = 1000
def naira_cost(p, truth, amounts, threshold):
    flagged = p >= threshold
    return amounts[(~flagged) & (truth == 1)].sum() + FALSE_ALARM * (flagged & (truth == 0)).sum()

p_train = sigmoid(A @ THETA)
thresholds = np.round(np.arange(0.01, 0.60, 0.01), 2)
costs = [naira_cost(p_train, y_train, amt_train, t) for t in thresholds]
BEST_THRESHOLD = float(thresholds[int(np.argmin(costs))])
flag = p_test >= BEST_THRESHOLD
CAUGHT = int((flag & (y_test == 1)).sum())
FALSE_ALARMS = int((flag & (y_test == 0)).sum())
TEST_COST = int(naira_cost(p_test, y_test, amt_test, BEST_THRESHOLD))
DO_NOTHING = int(amt_test[y_test == 1].sum())
print("threshold", BEST_THRESHOLD, "| caught", CAUGHT, "of", int(y_test.sum()), "| false alarms", FALSE_ALARMS,
      "| cost ₦", TEST_COST, "vs ₦", DO_NOTHING, "doing nothing")

# 4. Softmax regression: many classes at once.
iris = load_iris()
softmax_reg = LogisticRegression(C=10).fit(iris.data[:, (2, 3)], iris.target)   # petal length, petal width
IRIS_PROBA = softmax_reg.predict_proba([[5, 2]])[0]
print("5 cm × 2 cm petals:", iris.target_names[softmax_reg.predict([[5, 2]])[0]], IRIS_PROBA.round(3))

digits = load_digits()
Xd_train, Xd_test, yd_train, yd_test = train_test_split(digits.data, digits.target, test_size=0.2, random_state=42, stratify=digits.target)
dscaler = StandardScaler().fit(Xd_train)
digits_reg = LogisticRegression(max_iter=2000).fit(dscaler.transform(Xd_train), yd_train)
DIGITS_ACC = digits_reg.score(dscaler.transform(Xd_test), yd_test)
print("digits, softmax, test accuracy:", DIGITS_ACC)

plt.plot(losses)
plt.xscale("log"); plt.xlabel("Step"); plt.ylabel("Log loss"); plt.title("Learning to spot fraud"); plt.show()
