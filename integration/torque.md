# Static joint torque

Call jointTorque in torque.mjs with a Core envelope, positive weightN (force,
not mass), positive symmetric limitNm and a nonempty poses array. Each pose
has a unique name and payload coordinates xM (right) and yM (up) in metres
from the joint. The joint axis is normal to this vertical plane. Downward
weight has zero horizontal component, so only horizontal offset contributes.
A negative margin exceeds the rating. The minimum covers supplied poses,
not intervening motion. No link weight, acceleration or dynamic rating.
Run node --test integration/torque.test.mjs for synthetic examples.
