# Synthetic discipline references

Run node --test integration/reference.test.mjs on Node 24. Use the committed
reference.json absolute tolerances in the indicated units (roundoff allowance,
not measurement uncertainty). Missing calculators block qualification.
These hand derivations are independent of the implementation, not evidence
of external review or physical verification.

- Beam: virtual work, Euler–Bernoulli small bending, constant EI. By symmetry
  on each 1 m half the real and unit midspan-load moments are 12x and x/2.
  Twice the integral of 6x²/2000 from 0 to 1 is 0.002 m.
- Divider: Kirchhoff current law with ideal DC supply and exact resistors.
  At 6 V the upper supplies 3 mA and the two branches draw 1 and 2 mA.
- Heating: Newton cooling with constant input, uniform body, fixed ambient.
  The gap to 314 K falls from 16 to 4 K: two half-lives of 8 ln(2) s.
- Torque: static moment balance, symmetric rating, no link weight.
  The 0.2 m arm has sine 3/5 to gravity by the 3:4:5 triangle. A 25 N
  load needs 3 N·m versus zero inline, leaving 1 N·m worst margin.
