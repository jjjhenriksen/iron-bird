# Offline voltage record

From the repository root, run this synthetic example with Node 24:

    node --input-type=module <<'JS'
    import { importVoltage } from './integration/multimeter.mjs'
    const reading = importVoltage({
      instrument: 'Synthetic DMM 1', circuit: 'Divider B', point: 'TP2',
      reference: 'GND', source: 'synthetic notebook row 4',
      mode: 'DC', unit: 'mV', value: -123.4, range: 200, uncertainty: 0.5
    })
    console.log(JSON.stringify(reading))
    JS

Record the point relative to the reference. Choose DC or AC RMS and
use one unit (mV or V) for value, positive full scale and absolute
uncertainty. JSON numbers preserve numeric values, not display precision.
Pass the parsed object back to importVoltage to revalidate it.
The source is a label, never fetched. A photo is not transcribed.
The result remains unverified: it does not prove calibration, physical
execution, safety or compliance with a requirement.
