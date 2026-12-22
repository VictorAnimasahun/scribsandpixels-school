# Week 5 — How Models Actually Learn
**Theme:** For four weeks you've called `fit()` and trusted it. This week you open the box. You'll find the best line in one calculation, then the way almost every modern model really learns: start anywhere, feel the slope, take a small step downhill, repeat. Then you'll bend the line into a curve, learn to read when a model is too simple or too clever, put it on a leash, and finish by building Week 4's fraud probabilities yourself, from scratch.
**Big question:** *What does a model actually do, step by step, when it "learns" from data, and how do you keep it from learning too much?*

## Resources
| | Resource | How to use it |
|---|---|---|
| 📕 | Géron, *Hands-On Machine Learning*, Chapter 4 (pp. 115–155) | The pages in each day's lesson, after the plain-words explanation. Skip the equations on a first read if they slow you down; the lessons give you every one by hand first. |
| 📺 | [StatQuest: Linear Regression, Clearly Explained!!!](https://www.youtube.com/watch?v=nk2CQITm_eo) | Day 1: fitting a line by least squares. |
| 📺 | [StatQuest: Gradient Descent, Step-by-Step](https://www.youtube.com/watch?v=sDv4f4s2SB8) | Day 2: the same walk downhill, with every number shown. |
| 📺 | [3Blue1Brown: Gradient descent, how neural networks learn](https://www.youtube.com/watch?v=IHZwWFHWa-w) | Day 2, optional: the picture you'll need again for neural networks in Week 8. |
| 📺 | [StatQuest: Stochastic Gradient Descent, Clearly Explained!!!](https://www.youtube.com/watch?v=vMh0zPT0tLI) | Day 3. |
| 📺 | [StatQuest: Bias and Variance](https://www.youtube.com/watch?v=EuBBz3bI-aA) | Day 4: six minutes on the tradeoff. |
| 📺 | [StatQuest: Ridge (L2) Regression](https://www.youtube.com/watch?v=Q81RR3yKn30) and [Lasso (L1) Regression](https://www.youtube.com/watch?v=NGf0voTMlcs) | Day 5. |
| 📺 | [StatQuest: Logistic Regression](https://www.youtube.com/watch?v=yIYKR4sgzI8) and [ArgMax and SoftMax](https://www.youtube.com/watch?v=KpKog-L9veg) | Saturday. |
| 🌐 | [Géron's notebook for Chapter 4](https://github.com/ageron/handson-ml2/blob/master/04_training_linear_models.ipynb) | Optional: the book's code, with every figure. |

**The book's code and 2026's libraries.** Géron wrote Chapter 4 in 2019, and three of his lines no longer run. Use these instead (the sandboxes already do): `np.int` → plain `int`; `tol=-np.infty` → `tol=None`; `LogisticRegression(multi_class="multinomial", solver="lbfgs")` → just `LogisticRegression()`, which now does softmax by itself when there are more than two classes.

## Day 1 — Monday
**Topic:** The model, its cost, and the best line in one calculation
**Time:** ~1.5 hours

### Review (15 min)
From memory: the four boxes of a confusion matrix, and the formulas for precision and recall. Then: why did Week 4's fraud forest catch nothing at a threshold of 0.5?

### Lesson (30 min)
**The picture: an estate agent in Yaba.** Tolu sells flats near the University of Lagos. A seller asks, "What's my 100 m² flat worth?" Tolu has a rule of thumb from experience: *start from about a million naira, then add about ₦450,000 for every square metre.* That rule is a model. It has two numbers in it, and learning means finding the best two numbers from past sales.

**The model, in symbols** (Géron pp. 116–117). Write the rule as:

prediction = θ₀ + θ₁ × size

θ (theta) is just a name for the model's numbers, its **parameters**. θ₀ is the **bias term** (or intercept): where the line starts. θ₁ is the **weight** on size. With more features, each gets its own weight: θ₀ + θ₁ × size + θ₂ × age + … Géron writes it short as **θ · x** (a *dot product*: multiply each weight by its feature and add them up), with a fake feature x₀ = 1 so the bias fits the same pattern.

**How wrong is a line? The cost function** (p. 117). Three Yaba flats that sold last month:

| Size (m²) | 60 | 80 | 100 |
|---|---|---|---|
| Price (₦m) | 30 | 38 | 49 |

Try the line θ = (1, 0.475): it predicts 1 + 0.475 × 60 = **29.5**, then **39**, then **48.5**. The errors are 0.5, −1 and 0.5. Square them (so misses in either direction count, and big misses count extra) and average: (0.25 + 1 + 0.25) / 3 = **0.5**. That's the **mean squared error (MSE)**, Week 2's RMSE without the square root. Training means finding the θ with the **lowest MSE**. (Minimising the MSE or the RMSE gives the same θ, and the MSE is easier to work with.)

**The best line, by hand.** For one feature there's a short recipe. Average size 80, average price 39. Write how far each flat is from those averages: sizes −20, 0, +20; prices −9, −1, +10.
- slope θ₁ = (sum of size-gap × price-gap) / (sum of size-gap²) = (180 + 0 + 200) / (400 + 0 + 400) = 380 / 800 = **0.475**
- bias θ₀ = average price − slope × average size = 39 − 0.475 × 80 = **1**

So θ = (1, 0.475): ₦1m plus ₦475,000 a square metre. No other straight line has a lower MSE on these three flats.

**The Normal Equation: the same thing for any number of features** (pp. 118–120). Put the features in a table X, with a column of 1s in front (that's x₀; call the result X_b), and the prices in y. Then one formula gives the best θ directly:

θ = (X_bᵀ X_b)⁻¹ X_bᵀ y

Read it as: "multiply the table by itself turned sideways (ᵀ, the *transpose*), undo that (⁻¹, the *inverse*), and apply it to the prices." You never do it by hand beyond two features; NumPy does it in one line. It's called a **closed-form** solution: an answer from a formula, no searching.

:::hint
Optional check, for the curious. For the three flats, X_bᵀX_b = [[3, 240], [240, 20,000]] (the count, the sum of sizes, the sum of sizes squared) and X_bᵀy = [117, 9,740] (the sum of prices, the sum of size × price). Solving those two equations together gives θ₀ = 1 and θ₁ = 0.475, the same as the recipe. The recipe *is* the Normal Equation for one feature.
:::

**On the real data.** The housing file has **155 Yaba flats** with a size. The Normal Equation gives price ≈ **₦0.80m + ₦0.452m per m²**, and scikit-learn's `LinearRegression` finds exactly the same numbers (it uses a related, sturdier method called SVD, p. 120). A 100 m² flat comes out at about **₦46.0m**, and the line misses by about **₦13.1m** on average (RMSE). Add building age as a second feature and each year takes about **₦0.68m** off the price; the RMSE falls to about **₦12.1m**.

**When the Normal Equation gets slow** (p. 121). It's fast for many *rows* (sales), but the work grows with the *features* roughly like n² to n³: double the features and it takes about **5 to 8 times** as long (scikit-learn's SVD: about **4 times**). With 100,000 features it crawls. Predictions, though, stay fast. That's tomorrow's reason for a completely different method.

**Now read** Géron **pp. 115–121** ("Linear Regression", "The Normal Equation", "Computational Complexity"). Géron fits made-up data from y = 4 + 3x plus noise and gets θ = (4.215, 2.770): close, but noise stops any method from recovering the exact numbers.

### Practice (30 min)
Write the model and its cost yourself, solve the Normal Equation for three flats, then for all 155 Yaba flats, and check it against scikit-learn.

::sandbox ml-w05-d1-normal

### Mini-Task
Three Surulere flats sold for ₦20m (50 m²), ₦27m (70 m²) and ₦37m (90 m²). (1) Find the best line by hand with the recipe. (2) Predict an 80 m² flat. (3) Work out the line's MSE on the three flats. (4) The bias comes out negative: does a 0 m² flat really cost less than nothing? What does that tell you about using a line outside the sizes it learned from?

:::hint
Averages: 70 m² and ₦28m. Gaps: sizes −20, 0, +20; prices −8, −1, +9.
:::

**Check:** (1) slope = (160 + 0 + 180) / 800 = **0.425**; bias = 28 − 0.425 × 70 = **−1.75**. (2) −1.75 + 0.425 × 80 = **₦32.25m**. (3) predictions 19.5, 28, 36.5; errors 0.5, −1, 0.5; MSE = **0.5**. (4) No: the line only describes flats between 50 and 90 m². Far outside the data (a 0 m² flat, or a 1,000 m² mansion), a line learned from small flats means nothing.

### Log (5 min)
In your own words: what are θ₀ and θ₁, what is the cost function measuring, and what does "training" mean for a linear model?

## Day 2 — Tuesday
**Topic:** Gradient descent: walking down a hill in the fog
**Time:** ~1.5 hours

### Review (15 min)
Write the linear model's prediction and the MSE from memory. What does the Normal Equation give you, and why does it get slow with many features?

### Lesson (30 min)
**The picture: Olumo Rock at night.** You're on top of Olumo Rock in Abeokuta when the light goes, in thick harmattan haze. You can't see the bottom. But you can feel the ground under your feet: which way it slopes, and how steeply. So you step in the steepest downhill direction, feel again, step again. Steep ground, bigger steps; flat ground, you've arrived. That's **gradient descent** (Géron pp. 121–122), and it's how most models, including every neural network, learn.

The hill is the **cost function**: every possible θ has a height, its MSE. You start at a random θ (**random initialization**), feel the slope there, step downhill, and repeat until the ground is flat.

**By hand, with one number.** Take a simple bowl: cost(t) = (t − 3)² + 2. Its lowest point is at t = 3. The slope at any t is **2 × (t − 3)** (negative left of 3, positive right of it, zero at the bottom). Each step:

new t = t − η × slope

η (eta) is the **learning rate**: the size of your steps. Start at t = 0:

| Step | η = 0.1 | η = 1.1 |
|---|---|---|
| start | 0 | 0 |
| 1 | 0 − 0.1 × (−6) = **0.6** | 0 − 1.1 × (−6) = **6.6** |
| 2 | **1.08** | **−1.32** |
| 3 | **1.464** | **8.184** |

With η = 0.1, each step closes a fifth of the remaining gap: **26 steps** to get within 0.01 of the bottom. With η = 1.1 you leap across the valley and land higher up each time: the steps **diverge** (p. 123). With η = 0.01 you'd get there, but it takes **283 steps** (p. 122). Picking η is a real decision: it's a **hyperparameter**, chosen like any other (by trying, and grid search, p. 127).

**Bowls, holes and plateaus** (pp. 123–124). Some cost functions are bumpy: a **local minimum** is a dip that isn't the lowest point, and a **plateau** is so flat you barely move. The MSE of a linear model is kinder: it's **convex**, a single smooth bowl with one bottom. Gradient descent can't get stuck; it only needs a sensible η and enough steps.

**Scale your features, or the bowl stretches** (pp. 124–125). If one feature is in hundreds (size: 56 to 190 m²) and the bias works on 1s, the bowl becomes a long, narrow valley. Steps that suit the steep side are far too big for the long gentle side. On the Yaba flats with raw sizes in m², a learning rate of **0.0001 blows up** to nonsense, and **0.00001** gets the slope about right (0.458) but after 1,000 steps the bias has crept from 0 to only **0.005** of its true 0.80. Scale size first (Week 3's `StandardScaler`: z = (size − mean) / std) and the bowl is perfectly round: η = 0.1 is fine.

**The gradient: the slope in every direction at once** (pp. 125–126). With two parameters you feel the slope facing "θ₀" and facing "θ₁" separately (each is a *partial derivative*: "if I nudge only this number, how fast does the cost change?"). Put them together and you get the **gradient vector**:

gradient = (2 / m) × X_bᵀ (X_b θ − y)

In words: take each flat's error (prediction − price), weight it by each feature, average, and double. One step: **θ ← θ − η × gradient**.

**By hand, the first step on the scaled Yaba flats.** At θ = (0, 0) every prediction is 0, so every error is minus the price. The gradient comes out at **(−110.8, −34.9)**: "both numbers are too small, especially the first". With η = 0.1 the first step moves θ to **(11.08, 3.49)**. After 1,000 steps it's at **(55.40, 17.46)**, exactly the Normal Equation's answer for the scaled data. (17.46 is per *standard deviation* of size, 38.6 m²; divide and you get ₦0.452m per m² again.)

**When to stop** (p. 127). Don't guess a number of steps: stop when the gradient is tiny, i.e. its length drops below a small **tolerance** (ε). On the scaled flats, with a tolerance of 0.001, η = 0.1 is done after **53 steps**; η = 0.01 needs **578**. This version uses all the data for every step, so it's called **Batch Gradient Descent** (p. 126): slow on huge datasets, but happy with hundreds of thousands of features, where the Normal Equation gives up.

**Now read** Géron **pp. 121–128** ("Gradient Descent", "Batch Gradient Descent", and the "Convergence Rate" box). Figure 4-8 shows three learning rates side by side: too low, about right, too high.

### Practice (30 min)
Take the steps by hand, then train the Yaba model by gradient descent, stop it when the slope is flat, and watch unscaled sizes crawl or blow up.

::sandbox ml-w05-d2-descent

### Mini-Task
cost(t) = (t − 5)², so the slope is 2 × (t − 5). (1) Start at t = 1 with η = 0.25: write the first three positions. (2) Same start with η = 1.0: what happens? (3) A model uses two features: the price in naira (₦5,000,000 to ₦500,000,000) and the number of bedrooms (1 to 6). What goes wrong if you run gradient descent without scaling, and what's the fix?

**Check:** (1) 1 → **3** → **4** → **4.5**: each step halves the gap. (2) 1 → 9 → 1 → 9…: it bounces across the valley for ever, never landing (η = 1.0 is exactly on the edge; anything bigger diverges). (3) The bowl is stretched hundreds of millions of times longer in one direction: any η small enough not to blow up on the naira feature barely moves the bedrooms weight, so training crawls (or explodes). Standardize both features first (`StandardScaler`).

### Log (5 min)
Explain gradient descent to a friend using the hill in the fog. Where do the learning rate and the gradient fit in the story?

## Day 3 — Wednesday
**Topic:** One at a time or a few at a time: stochastic and mini-batch gradient descent
**Time:** ~1.5 hours

### Review (15 min)
Write the gradient-descent step from memory. What happens with a learning rate that's too small, and one that's too big? Why must features be scaled?

### Lesson (30 min)
**The picture: tasting the jollof.** A caterer is cooking jollof rice for a 500-guest wedding in Ibadan and wants to get the salt right.
- **Batch:** before each adjustment, taste a spoon from *every* pot. Accurate, but by the time you've tasted them all the guests have arrived.
- **Stochastic:** taste one spoon from one random pot, adjust, taste another random spoon, adjust. Fast, but jumpy: one salty spoon sends you the wrong way.
- **Mini-batch:** taste five spoons from five random pots, adjust on their average. Nearly as fast, much steadier.

**Stochastic Gradient Descent (SGD)** (pp. 128–129). Batch GD looks at all m examples for every step: with 2 million payments a day, that's 2 million rows per tiny step. SGD picks **one random example**, works out the gradient from it alone, and steps. Each step is cheap, and only one row needs to be in memory, so it can learn from huge datasets, or from data that keeps arriving (Week 1's *online learning*).

The price is noise. One flat's opinion isn't everyone's, so the cost **bounces** up and down instead of falling smoothly, decreasing only on average. Near the bottom it keeps jiggling and never quite settles (Figure 4-9). On a bumpy cost function, that jiggling can even help it jump out of a local minimum.

**The cure: a learning schedule** (p. 129). Take big steps at first (quick progress), then smaller and smaller ones so it settles. Géron's schedule is η = t₀ / (t + t₁) with t₀ = 5, t₁ = 50, where t counts the steps: η starts at 5 / 50 = **0.1**, is **0.05** by step 50, and **0.01** by step 450. Cool it too fast and it freezes before the bottom; too slowly and it wanders. (The name for the idea, *simulated annealing*, comes from blacksmiths cooling hot metal slowly.)

**Epochs** (p. 129). One pass through m examples is an **epoch**. For the 155 Yaba flats, 50 epochs of SGD is 50 × 155 = **7,750** one-flat steps. With the schedule, SGD ends at about **(55.60, 17.42)**, a cost of **170.61** against the best possible **170.57**: not perfect, but extremely close, with every step touching one flat instead of 155.

**Mini-batch gradient descent** (pp. 130–131). Steps on small random batches (say 20 flats), the middle road. It's steadier than SGD, and on a computer the average of 20 or 256 rows costs about the same as one row, because hardware (especially graphics cards, GPUs) does many multiplications at once. This is what neural networks use.

**Same learning rate (0.05), same 50 epochs, on the Yaba flats:**

| Method | Steps | Final cost | Behaviour |
|---|---|---|---|
| Stochastic (1 flat per step) | 7,750 | about **242** | still bouncing wildly |
| Mini-batch (20 flats) | 400 | about **172** | close, small wobbles |
| Batch (all 155) | 50 | **170.66** | smooth, still creeping down |

The best possible is 170.57. A fixed η of 0.05 is too big for single flats (each one pulls hard), fine for batches of 20. With a schedule, all three would end up at the bottom.

**scikit-learn's version** (p. 130). `SGDRegressor(max_iter=1000, tol=1e-3, penalty=None, eta0=0.01)` runs up to 1,000 epochs, starting at η = 0.01 with its own schedule, and stops when an epoch improves the loss by less than 0.001. On the scaled Yaba flats it stops by itself after **47 epochs**, at **(55.39, 17.43)**.

**Which one when?** Géron's Table 4-1 (pp. 131–132), in one line each: the **Normal Equation** and SVD need no tuning and no scaling but slow down with many features; **Batch GD** handles many features but is slow with many rows; **SGD and mini-batch** handle both and can learn bit by bit, but need a learning rate and scaled features. After training they all give the same kind of model.

**Now read** Géron **pp. 128–132** ("Stochastic Gradient Descent", "Mini-batch Gradient Descent", Table 4-1).

### Practice (30 min)
Train the Yaba model one random flat at a time with the schedule, compare batch sizes of 1, 20 and 155, then let `SGDRegressor` do it.

::sandbox ml-w05-d3-sgd

### Mini-Task
A Lagos bank trains a fraud model on **2,000,000** payments a day. (1) How many payments does one step look at with batch GD, SGD, and mini-batches of 256? (2) How many steps make one epoch for each? (3) New payments arrive all day: which methods can keep learning from them without starting over? (4) With Géron's schedule (t₀ = 5, t₁ = 50), what is η at step 450?

**Check:** (1) 2,000,000 · 1 · 256. (2) batch: **1** step per epoch; SGD: **2,000,000**; mini-batch: 2,000,000 / 256 = 7,812.5, so **7,813** (the last batch is smaller). (3) SGD and mini-batch: they learn from a few rows at a time (online learning). Batch GD and the Normal Equation need all the data at once. (4) 5 / (450 + 50) = **0.01**.

### Log (5 min)
In one paragraph, using the jollof picture: what do you gain and lose by tasting one spoon at a time, and what does the learning schedule fix?

## Day 4 — Thursday
**Topic:** Curves from a linear model, learning curves, and the bias/variance tradeoff
**Time:** ~1.5 hours

### Review (15 min)
Batch, stochastic or mini-batch: which looks at the most data per step, which bounces most, and which do neural networks use? What is an epoch?

### Lesson (30 min)
**The picture: Mallam Sani's suya stand on Allen Avenue.** Sales are slow at 4 pm, climb as people leave work, peak in the evening, and fall away towards 11 pm. Sani wants to know when to have the most meat on the fire. The sandbox uses made-up records of 100 half-hour slots with a known pattern (**40 + 30x − 4x²** sticks, where x is hours after 4 pm) plus noise of about 8 sticks that no model can predict. Because we know the real pattern, we can see whether each model finds it.

**A straight line can't bend** (p. 132). The best line through the slots is about 70.5 + 3.1x: it misses by about **15.8 sticks** on average, because the real pattern goes up *and then down*.

**Polynomial regression: give the line a squared feature** (pp. 132–133). Here's the trick: keep the linear model, but add **x²** as a second feature. At 7 pm, x = 3, so the features become **[3, 9]**. The model is still "weights × features, added up", but now it can draw a curve. Fitted, it says about **38.3 + 31.2x − 4.17x²** (the truth: 40 + 30x − 4x²), misses by about **7.8 sticks** (almost exactly the noise), and peaks **3.74 hours after 4 pm: about 7:45 pm**. At 7 pm the line says about 80 sticks; the curve says 94, and so does the real pattern.

scikit-learn does this with `PolynomialFeatures(degree=2)`. With several features it also adds the **combinations** (p. 134): from a and b at degree 3 you get a, b, a², ab, b², a³, a²b, ab², b³, **9 features**. The count explodes quickly: 10 features at degree 3 is already 286 (counting the 1 for the bias). Géron warns: beware of the **combinatorial explosion**.

**Too simple, too clever** (p. 134). Then why not degree 10, or 300? A high-degree curve can wiggle through every training point, noise and all: that's Week 1's **overfitting**. The line is **underfitting**. Hold out 20 slots and measure both sides (RMSE in sticks):

| Model | Training slots | Validation slots |
|---|---|---|
| Degree 1 (line) | 15.4 | 17.8 |
| Degree 2 | 8.0 | 7.4 |
| Degree 10, trained on all 80 slots | 7.5 | 7.5 |
| Degree 10, trained on only **15** slots | under 4 | **over 100** |

With plenty of data, degree 10 behaves; with 15 slots it bends wildly between the points and its validation error explodes. The same model, very different results: so how do you tell what's going on?

**Learning curves** (pp. 135–137). Train on the first 1 slot, then 2, then 3 … up to 80, and after each, plot the error on those training slots and on the validation slots.
- **The line** (Figure 4-15): with 1 or 2 slots it fits perfectly (error 0), then the training error rises as the curve becomes impossible to follow; the validation error falls as it learns. Both meet on a **high plateau**, around 15 and 18 sticks at 80 slots. That's **underfitting**: close curves, both high. **More data won't help**; you need a better model or better features.
- **Degree 10** (Figure 4-16): with 5 slots it fits them perfectly and is wildly wrong on the validation slots, a **huge gap**. The gap narrows as data grows, closing to about 7.5 on both sides by 80 slots. A gap is the mark of **overfitting**, and **more data helps** until the curves meet.

**Bias, variance, and the error nobody can remove** (pp. 137–138). A model's error on new data has three parts:
- **Bias:** wrong assumptions, like assuming a line when the truth is a curve. High bias means underfitting. (Not the same as the bias *term* θ₀.)
- **Variance:** too sensitive to the particular training examples, like the 15-slot degree-10 curve that would look completely different with 15 other slots. High variance means overfitting.
- **Irreducible error:** noise in the data itself. Here, about 8 sticks: the customers who just didn't come. Only better data (fixing the source) removes it.

Make a model more complex and bias falls while variance rises; simpler, the reverse. That's the **bias/variance tradeoff**. Degree 2 hits the sweet spot here, but only because the data really was made from a curve of degree 2. With real data you won't know, so you **measure**: cross-validation and learning curves.

**Now read** Géron **pp. 132–138** ("Polynomial Regression", "Learning Curves", "The Bias/Variance Tradeoff").

### Practice (30 min)
Fit a line and a curve to Sani's evening, compare degrees on held-out slots, and draw learning curves for an underfitting and an overfitting model.

::sandbox ml-w05-d4-curves

### Mini-Task
(1) What does `PolynomialFeatures(degree=2, include_bias=False)` turn the row [2, 3] into? (2) Diagnose each set of learning curves, and say what to do: (a) both curves high and close together, flat for the last half · (b) training error low, validation error much higher, the gap shrinking as data grows · (c) both low and close together. (3) How many features does degree 2 make from 3 features a, b and c (no bias column)?

**Check:** (1) **[2, 3, 4, 6, 9]**: a, b, a², ab, b². (2) (a) underfitting (high bias): use a more complex model or better features; more data won't help · (b) overfitting (high variance): get more data, simplify the model, or regularize (tomorrow) · (c) a good fit: stop and test. (3) **9**: a, b, c, a², b², c², ab, ac, bc.

### Log (5 min)
Explain the bias/variance tradeoff using two students: one who only read the summary, and one who memorised the past questions word for word.

## Day 5 — Friday
**Topic:** Regularization: Ridge, Lasso, Elastic Net and early stopping
**Time:** ~1.5 hours

### Review (15 min)
Draw the learning curves of an underfitting and an overfitting model from memory. What are bias, variance and irreducible error, in one line each?

### Lesson (30 min)
**The picture: a rubber band on every weight.** Yesterday's 15-slot curve overfitted because nothing stopped its weights growing huge: some were in the hundreds of millions, pulling against each other to bend through every point. **Regularization** (pp. 138–139) ties a rubber band from each weight to zero. The model still tries to fit the data, but every big weight now costs something, so it only grows a weight that really earns its keep.

**Ridge regression: the band pulls on the squares** (pp. 138–140). Add a penalty to the cost while training:

J(θ) = MSE(θ) + α × ½ × (θ₁² + θ₂² + … + θₙ²)

α (alpha) is how strong the band is. α = 0 is plain linear regression; a huge α flattens everything to a line through the average. The bias θ₀ is **not** penalized (the sum starts at θ₁), and the penalty is only for training: you still judge the finished model by its plain RMSE. **Scale the features first**: the penalty treats every weight alike, so a feature in naira and one in bedrooms must be on the same scale.

On the 15 slots, plain degree 10 was off by **over 100 sticks** on the validation slots. With Ridge:

| α | Validation RMSE (sticks) |
|---|---|
| 0.01 | **7.7** |
| 1 | 10.8 |
| 100 | 13.2 |

A tiny band rescues it; too strong a band flattens the curve back towards underfitting. α is a hyperparameter, so you choose it by validation (or grid search), never by the test set. (scikit-learn's `alpha` is scaled a little differently from the book's formula, which is one more reason to pick it by measuring.)

**Lasso: the band pulls on the sizes** (pp. 141–143):

J(θ) = MSE(θ) + α × (|θ₁| + |θ₂| + … + |θₙ|)

The difference looks tiny, but it changes the result. **By hand,** with α = 1, compare two pairs of weights that fit equally well:

| Weights | Ridge penalty: ½ × (sum of squares) | Lasso penalty: sum of sizes |
|---|---|---|
| (5, 0) | ½ × 25 = **12.5** | **5** |
| (3, 3) | ½ × 18 = **9** | **6** |

Ridge prefers (3, 3), spreading the weight around. Lasso prefers (5, 0): it's happy to push a weight **all the way to zero**. So Lasso does **feature selection**: it switches off features that don't help (p. 141).

**Lasso on the Yaba flats.** Take the 155 flats, six real features (size, age, bedrooms, bathrooms, parking, serviced) and add **five columns of pure random noise**, junk with no link to price. Plain linear regression gives all five junk columns a weight; one of them gets −1.96, bigger than parking's 0.92. With only 155 flats, noise can *look* useful by chance. Lasso with α = 2 sets **every junk weight to zero** and keeps just four features: size, age, bathrooms and serviced. It also drops bedrooms, which tells you nothing that size doesn't already say. Ridge at α = 10 shrinks every weight but keeps all eleven.

**Elastic Net: a mix of both** (p. 143). The penalty is r × Lasso's + (1 − r) × Ridge's, with r between 0 and 1 (`l1_ratio` in scikit-learn). At the same α = 2 with r = 0.5 it keeps eight of the eleven columns, two junk ones included: the Ridge half shrinks instead of deleting. Géron's advice (p. 143): almost always use **some** regularization; **Ridge** is a good default; prefer **Lasso or Elastic Net** if you suspect only a few features matter; prefer **Elastic Net over Lasso** when there are more features than rows or when features are strongly linked (like size and bedrooms).

**Early stopping: stop revising at your best mock** (pp. 144–145). A JAMB candidate's mock scores rise for weeks, then she starts cramming trivia, getting tired, and her scores slip. The smart move: note the week of her best mock, and go into the exam with *that* preparation. For gradient descent: keep measuring the validation error while training, and keep the model from the step where it was lowest. On the 15 slots, by hand with batch GD: the validation error is lowest, about **7.46 sticks, at step 1,600**. By step 20,000 the training error has kept falling to **5.79** while the validation error has climbed back to **8.16**: the model has started learning the noise. Geoffrey Hinton called early stopping a **"beautiful free lunch"**. With SGD or mini-batch the curve is bumpy, so wait a while after the minimum before stopping, then roll back to the best model.

**Now read** Géron **pp. 138–145** ("Regularized Linear Models": "Ridge Regression", "Lasso Regression", "Elastic Net", "Early Stopping"). Figure 4-19 shows *why* Lasso hits zeros: its penalty is shaped like a diamond with corners on the axes. The subgradient detail on p. 143 is optional.

### Practice (30 min)
Work the penalties by hand, rescue the overfitted curve with Ridge, let Lasso throw the junk out of the Yaba data, and stop gradient descent at its best step.

::sandbox ml-w05-d5-regularize

### Mini-Task
A model has a training MSE of 4.0 and weights θ₁ = 2, θ₂ = −1, θ₃ = 0.5. With α = 0.1, work out its cost under (1) Ridge, (2) Lasso, (3) Elastic Net with r = 0.5. (4) A model's validation RMSE after each epoch is 12, 9, 7.5, 7.1, 7.3, 7.9. With early stopping, which epoch's model do you keep? (5) You have 40 features but believe only 5 matter. Ridge, Lasso or Elastic Net?

**Check:** (1) 4 + 0.1 × ½ × (4 + 1 + 0.25) = **4.2625**. (2) 4 + 0.1 × (2 + 1 + 0.5) = **4.35**. (3) 4 + 0.5 × 0.1 × 3.5 + 0.5 × ½ × 0.1 × 5.25 = 4 + 0.175 + 0.13125 = **4.30625**. (4) Epoch **4** (7.1): it rose after that, so roll back to it. (5) **Lasso or Elastic Net**: they push the useless weights to zero (Elastic Net if some of the 40 are strongly linked to each other).

### Log (5 min)
Why does a penalty on the weights reduce overfitting? Answer with the rubber-band picture, then say in one line how Lasso differs from Ridge.

## Day 6 — Saturday
**Topic:** Project day: logistic and softmax regression, with your own gradient descent
**Time:** ~2.5 hours

### Review (30 min)
Without notes: the linear model, the MSE, the Normal Equation, the gradient-descent step, batch vs stochastic vs mini-batch, polynomial features, the two kinds of learning curve, Ridge vs Lasso, early stopping. One line each.

### Lesson (30 min)
**The picture: Week 4's fraud alarm, rebuilt from parts.** In Week 4 your random forest gave every payment a probability of fraud. Today you'll build a model that gives probabilities from the parts you already know: a weighted sum, a squashing curve, and gradient descent.

**Logistic regression: squash the score into a probability** (pp. 145–147). Compute a score exactly like linear regression, t = θ · x, then pass it through the **logistic** (or **sigmoid**) function, an S-shaped curve:

σ(t) = 1 / (1 + e^(−t))

**By hand:** σ(−4) ≈ **0.02**, σ(−2) ≈ **0.12**, σ(0) = **0.5**, σ(2) ≈ **0.88**, σ(4) ≈ **0.98**. Any score, however large or small, becomes a number between 0 and 1: a probability. The model predicts "yes" when the probability is 0.5 or more, which is the same as the score being 0 or more. (The score is called the **logit**, or *log-odds*, p. 147.)

**The cost: punish confident mistakes** (pp. 147–148). For one payment the model said "fraud with probability p":
- if it **was** fraud, the cost is **−log(p)**;
- if it **wasn't**, the cost is **−log(1 − p)**.

**By hand:** say 90% for a real fraud: −log(0.9) = **0.105**, a small cost. Say 90% for an innocent payment: −log(0.1) = **2.303**, a big one. Say 99% and be wrong: **4.6**. A shrug (50%) always costs **0.693**. Average this over all payments and you get the **log loss** (Equation 4-17). There's no Normal Equation for it, but it's **convex** (one bowl), so gradient descent finds the bottom. And the gradient looks almost exactly like linear regression's (p. 148):

gradient = (1 / m) × X_bᵀ (σ(X_b θ) − y)

Each payment's error (probability − truth) times its features, averaged. That's it: you already know how to train it.

**Decision boundary** (pp. 148–151). On Géron's iris flowers, using petal width alone, the model is 50/50 at about **1.66 cm**: wider petals, it says *Iris virginica*. With two features the 50% line is a straight line across the chart (Figure 4-24): a linear model draws straight boundaries. Logistic regression is regularized with ℓ2 (Ridge's penalty) by default in scikit-learn, controlled by **C**, which is the *inverse* of α: **higher C, less regularization** (p. 151).

**Softmax regression: many classes at once** (pp. 151–154). Each class gets its own score. **Softmax** turns the scores into probabilities that add up to 1: raise e to each score, then divide by the total. **By hand,** a model guessing a phone number's network gives scores MTN 2, Airtel 1, Glo 0: e² = 7.39, e¹ = 2.72, e⁰ = 1, total 11.11, so **MTN 66.5%, Airtel 24.5%, Glo 9.0%**. It predicts the class with the highest probability. Its cost is the **cross entropy**: −log(probability given to the right class), here −log(0.665) = 0.41 if it really was MTN. With two classes, cross entropy *is* the log loss. Softmax picks **one** class per case, so use it for mutually exclusive classes (one network per number), not for tagging several things in one photo (p. 152).

Géron's iris example (p. 154): a flower with 5 cm × 2 cm petals is *Iris virginica* with about **94.3%** probability (the book prints 94.2%, from an older library). On Week 4's digits, scaled softmax regression scores about **97.2%** on the test images. Measured Week 4's way (3-fold cross-validation on the training images) it gets about **96.6%**, against **94%** for Week 4's ten separate SGD detectors.

**The project, step by step:**
1. Write the sigmoid, the cost of one prediction, and softmax, and check them against the hand-worked numbers.
2. **Train a logistic regression on the 4,000 payments with your own gradient descent**: the same 80/20 split as Week 4, eight features (log of the amount, night-time, distance, new device, foreign card, payments in the last 24 h, account age, online), scaled. It starts at a log loss of **0.693** (θ = 0, a shrug for every payment), ends near **0.070** after 5,000 steps with η = 1.0, and lands within 0.01 of scikit-learn's own weights.
3. **Read the weights.** All eight features scaled alike, so the sizes compare: the strongest is **account age, negative**. Old accounts are safer; brand-new ones are where fraud lives.
4. **Test it.** On the test payments it ranks fraud with a ROC AUC of about **0.933**.
5. **Set the threshold in naira**, exactly as in Week 4 (a missed fraud costs its amount, a false alarm ₦1,000), choosing on the *training* payments. The cheapest threshold is **0.04**. Tested once: it catches **21 of 23** frauds with **84** false alarms, a cost of **₦98,550** against **₦1,590,750** for doing nothing. Week 4's forest cost about ₦236k on the same test payments.

**Be honest about that win.** This simple model beats the forest partly because the course's fraud data was *generated* from a weighted sum of exactly these kinds of features, the shape logistic regression assumes. Real fraud is messier. The lesson isn't "logistic always wins"; it's **always compare a simple model with a complex one**, because sometimes the simple one is right, and then it's faster, cheaper and far easier to explain to a bank's risk committee.

**Now read** Géron **pp. 145–155** ("Logistic Regression": "Estimating Probabilities", "Training and Cost Function", "Decision Boundaries", "Softmax Regression", and the "Cross Entropy" box), then the exercises on **p. 155**.

### Weekly Project (1 hour 30 min)
**Build the fraud probability machine.** One script: the formulas by hand, logistic regression trained by your own gradient descent, the threshold in naira, then softmax on flowers and digits.

::sandbox ml-w05-d6-logistic

Then, in your notebook:
1. **What if a false alarm cost ₦5,000?** Change `FALSE_ALARM`, run again, and write down the new threshold, the frauds caught on the test set, the false alarms, and the cost.
2. Write a **5-line note to the bank's head of fraud**: what this model does, how it compares with last week's forest, why you'd still keep testing both, and which single feature drives it most (and why that makes sense).
3. Answer Géron's **exercises 1–11** (p. 155) in your own words, a line or two each. Exercise 12 (softmax with early stopping, from scratch) is an optional challenge: you have every piece.

**Check:** at ₦5,000 the cheapest threshold rises to **0.06**: it catches **19 of 23** frauds with **58** false alarms, for **₦334,400**. Dearer false alarms push the threshold up, exactly as in Week 4.

:::hint
Exercises, short answers to check yourself against: (1) a gradient-descent method (stochastic or mini-batch; batch if it fits in memory), not the Normal Equation. (2) Gradient descent suffers (a stretched bowl, slow); scale the features. (3) No: the log loss is convex. (4) Close, but not identical: they all approach the bottom; SGD and mini-batch keep wobbling unless the learning rate shrinks. (5) Most likely the learning rate is too high and it's diverging (if the training error rises too); if only the validation error rises, it's overfitting: stop early. (6) No: the curve is bumpy; wait a while and roll back to the best model. (7) SGD gets near fastest; batch GD actually converges; give the others a learning schedule. (8) Overfitting: simplify (lower degree), regularize, or get more data. (9) High bias: reduce α. (10) Ridge: some regularization almost always helps; Lasso: when few features matter; Elastic Net: when features outnumber rows or are strongly linked. (11) Two logistic regressions: the labels aren't exclusive (a photo can be outdoor *and* night-time).
:::

### Log (10 min)
What does the log loss punish hardest, and why is that the right thing to punish for a fraud model?

## Quiz
1. Write the linear regression model and the MSE. What do θ₀ and θ₁ mean for a flat's price?
2. What does the Normal Equation give you, and when does it become too slow?
3. Explain gradient descent with the hill in the fog. What is the learning rate, and what happens when it is too small or too large?
4. Why must features be scaled before gradient descent? Describe the stretched bowl.
5. What are batch, stochastic and mini-batch gradient descent? Give one advantage of each.
6. What is a learning schedule, and why does stochastic gradient descent need one?
7. How does polynomial regression let a linear model fit a curve? What is the combinatorial explosion?
8. Sketch the learning curves of an underfitting and an overfitting model. What helps each?
9. Define bias, variance and irreducible error. What is the tradeoff?
10. How do Ridge, Lasso and Elastic Net differ? Why does Lasso set some weights to zero?
11. What is early stopping, and why did Hinton call it a free lunch?
12. How does logistic regression turn a score into a probability? What does the log loss punish, and what does softmax add?
