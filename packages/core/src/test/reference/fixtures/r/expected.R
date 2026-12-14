# Produces expected.json: what R says about the fixed datasets in datasets.json, for the nightly cross-check
# (packages/core/src/nightly/r-cross-check.nightly.ts). Nothing in the expected values is typed by hand.
#   - cor.test (Pearson and Spearman) for each pair of correlations;
#   - ppcor::pcor.test for each partial correlation;
#   - cor.test of each delay for the lagged correlation (the first series' value in a period against the second's `lag` periods later);
#   - forecast::ets with the smoothing fixed to the Methods' own (Holt: alpha 0.5, beta* 0.15; Holt-Winters additive: alpha 0.5, beta* 0.05,
#     gamma 0.3; beta* is alpha times the trend's own smoothing factor), the start values left to R, and its typical miss and forecasts.
# Run: Rscript expected.R <folder of datasets.json>   (the nightly job installs jsonlite, ppcor and forecast and runs it again; expected.json is committed so a laptop can run the check)
suppressMessages({ library(jsonlite); library(ppcor); library(forecast) })
dir <- commandArgs(trailingOnly = TRUE)[1]
d <- fromJSON(file.path(dir, "datasets.json"), simplifyVector = FALSE)
S <- lapply(d$series, function(v) as.numeric(unlist(v)))

out <- list(versions = list(R = R.version.string, ppcor = as.character(packageVersion("ppcor")), forecast = as.character(packageVersion("forecast"))))

out$correlations <- lapply(d$correlations, function(p) {
  x <- S[[p[[1]]]]; y <- S[[p[[2]]]]
  pe <- cor.test(x, y, method = "pearson")
  sp <- suppressWarnings(cor.test(x, y, method = "spearman", exact = FALSE))
  list(a = p[[1]], b = p[[2]], n = length(x), pearson_r = unname(pe$estimate), pearson_p = pe$p.value, spearman_rho = unname(sp$estimate))
})

out$partials <- lapply(d$partials, function(p) {
  Z <- do.call(cbind, lapply(p$held, function(h) S[[h]]))
  r <- pcor.test(S[[p$a]], S[[p$b]], Z)
  list(a = p$a, b = p$b, held = unlist(p$held), estimate = r$estimate, p = r$p.value, n = r$n)
})

out$lagged <- lapply(d$lagged, function(p) {
  x <- S[[p$a]]; y <- S[[p$b]]; n <- length(x)
  lags <- lapply(0:p$maxLag, function(k) list(lag = k, n = n - k, r = unname(cor.test(x[1:(n - k)], y[(1 + k):n])$estimate)))
  list(a = p$a, b = p$b, lags = lags)
})

out$ets <- lapply(d$ets, function(p) {
  y <- ts(S[[p$series]], frequency = p$season, start = c(2020, 1))
  holt <- ets(y, model = "AAN", alpha = 0.5, beta = 0.15, damped = FALSE)
  hw <- ets(y, model = "AAA", alpha = 0.5, beta = 0.05, gamma = 0.3, damped = FALSE)
  # The forecasts and the ends of R's 80 % range for each.
  ahead <- function(model) {
    f <- forecast(model, h = 3, level = 80)
    list(sigma = sqrt(model$sigma2), forecast = as.numeric(f$mean), lower80 = as.numeric(f$lower), upper80 = as.numeric(f$upper))
  }
  list(series = p$series, season = p$season, holt = ahead(holt), holtWinters = ahead(hw))
})

write(toJSON(out, auto_unbox = TRUE, digits = NA, pretty = TRUE), file.path(dir, "expected.json"))
