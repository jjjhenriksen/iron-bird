# Time to an upper temperature limit

Call heatingThreshold in heating.mjs with a Core envelope, ambientK, initialK,
limitK (absolute kelvin), steadyRiseK (constant power × thermal resistance,
in kelvin) and tauS (thermal resistance × heat capacity, in seconds).
All must be positive. One uniform body, fixed ambient and constant properties.
The equilibrium gap decays exponentially. For a reachable higher target,
time = tauS × ln(1 + needed/headroom), using the differences in the sheet.
Already at or above the limit returns zero; unreachable returns null, not zero.
This is a floating-point model, not a measured safety limit or duty-cycle model.
Run node --test integration/heating.test.mjs for synthetic cases.
