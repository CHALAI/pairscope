# How prompt correlation affects interval coverage

**Question.** Four reviewers assess the same 40 prompts. How much information do their 160 votes give us about the expected preference margin on new prompts?

At a within-prompt score correlation of 0.50, only **772 of 1,000** nominal 95% intervals covered the true margin when we resampled the votes individually. Resampling whole prompts raised that count to **931**. The average interval widened from 0.266 to 0.430 margin units. The point estimate stayed the same for every panel.

![Coverage of 95% intervals and average width for prompt and vote resampling across four levels of correlation](coverage.svg)

A practical implication for review budgets is that adding more distinct prompts can improve precision when reviewers tend to agree on the same questions. If votes coincide perfectly, four votes on one prompt provide just one independent observation in this model.

## A controlled comparison

We simulated 1,000 complete panels for each of four settings. Each prompt has four scores. A first-model win scores +1, a tie 0, and a second-model win −1. Their probabilities are 45%, 20% and 35%, so the true average score is **+0.10**. Every prompt has the same number of votes. Averaging over prompts and averaging over votes therefore give the same point estimate.

For each new prompt, flip a coin with probability ρ of heads. On heads, draw one score and give it to all four reviewers. On tails, draw four independent scores. Prompts are independent. The correlation between any two scores on the same prompt is exactly ρ. They can agree by chance even at ρ = 0.

We fit two intervals to each panel.

- **By prompt.** [The study](coverage.js) encodes the scores in four blind sessions with different side assignments. [PairScope](../src/panel.js) recovers the votes by model, averages them for each prompt and resamples 40 prompt averages with replacement.
- **By vote.** The comparator uses the same interval function to resample the 160 individual scores with replacement. This treats scores within a prompt as independent.

Each interval takes the 2.5th and 97.5th percentiles of 2,000 bootstrap means by nearest rank. We use the application's fixed resampling seed in every fit. Coverage is the fraction of panels whose interval contains +0.10, including either endpoint. The reported width is the average upper minus lower endpoint.

## Results

| Within-prompt correlation | Prompt coverage ± MCSE | Vote coverage ± MCSE | Gain ± MCSE (percentage points) | Mean width, prompt / vote |
| ---: | ---: | ---: | ---: | ---: |
| 0.00 | 95.1% ± 0.68 pp | 94.5% ± 0.72 pp | +0.6 ± 0.49 | 0.274 / 0.268 |
| 0.25 | 95.3% ± 0.67 pp | 86.8% ± 1.07 pp | +8.5 ± 0.88 | 0.362 / 0.267 |
| 0.50 | 93.1% ± 0.80 pp | 77.2% ± 1.33 pp | +15.9 ± 1.16 | 0.430 / 0.266 |
| 1.00 | 94.8% ± 0.70 pp | 65.9% ± 1.50 pp | +28.9 ± 1.43 | 0.542 / 0.265 |

At zero correlation both procedures were close to 95%. Prompt resampling also fell short of 95% at ρ = 0.50, by 1.9 percentage points. The experiment supports adjusting for dependence while leaving room to improve calibration with small numbers of prompts.

Monte Carlo standard errors (MCSE) measure uncertainty due to the limited number of simulated panels. Each is the sample standard deviation of a trial statistic divided by √1,000. The gain uses **paired** coverage differences, since both procedures see the same votes. These errors describe the simulation, separately from the interval shown for any one review.

## Check against the known sampling variance

The variance of a score is 0.45 + 0.35 − 0.10² = 0.79. The covariance of two scores for the same prompt is 0.79ρ. Summing 160 variances and the covariances within each group of four gives the following standard deviation of the estimated margin.

```text
SD = sqrt(0.79 × (1 + 3ρ) / 160)
```

| Correlation | Simulated mean | Simulated SD | Expected SD |
| ---: | ---: | ---: | ---: |
| 0.00 | 0.0953 | 0.0704 | 0.0703 |
| 0.25 | 0.0999 | 0.0915 | 0.0930 |
| 0.50 | 0.1021 | 0.1133 | 0.1111 |
| 1.00 | 0.1035 | 0.1437 | 0.1405 |

The expected SD doubles between the first and last settings. The mean width of the vote interval barely changes, which explains its poor coverage when reviewers agree strongly.

## Scope

This experiment isolates prompt dependence for a balanced panel. It assumes no skips, no post-reveal votes, no repeated topics across prompts and no persistent reviewer preferences across questions. It does not estimate how often real reviewers agree or which model performs better. If people consistently favor one model, or prompts share sources, resampling prompts alone may still underestimate uncertainty. With uneven participation, the two averaging rules can also target different quantities.

## Reproduce

The published results came from one CPU task on a Slurm cluster running Node.js 22.22.1. To rerun, use Node.js 22 from the project root. The study needs no packages, model calls, network access or private reviews. The full run is CPU intensive. The smoke option exercises the same path with three trials and 100 resamples per setting.

```sh
node --test experiments/coverage.test.js
node experiments/coverage.js --quick
node experiments/coverage.js > reproduced.json
cmp reproduced.json experiments/coverage.json
node experiments/chart.js > reproduced.svg
cmp reproduced.svg experiments/coverage.svg
```

[The results file](coverage.json) contains the configuration, counts, estimates and standard errors. Trial scores use a single xorshift32 stream seeded at 910733, with conditions generated in the order listed. The interval engine sorts the inputs and starts a separate Park–Miller stream at 171021 on every call. The chart reads the published results file and checks that its configuration matches the full study.
