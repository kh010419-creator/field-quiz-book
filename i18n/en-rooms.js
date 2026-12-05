/* English labels for the 22 rooms — merged into window.FQB_ROOMS when the app runs in EN. */
(function (global) {
  'use strict';
  global.FQB_EN_ROOMS = {
    robot: {
      name: 'Robots & PLC',
      desc: 'Setup, commissioning, teaching',
      intro: 'From install to mass production — the manual has the order, not the feel.',
      deep: 'Deep dive · Interlocks and comms troubleshooting'
    },
    electric: {
      name: 'Electrical & Facilities',
      desc: 'Breakers, wiring, measurement',
      intro: 'A single wire or breaker is where most site mistakes begin.',
      deep: 'Deep dive · Insulation and earth testing'
    },
    factory: {
      name: 'Plant & Safety',
      desc: 'Ramp-up, quality, risky work',
      intro: 'What you only learn once the line is actually running.',
      deep: 'Deep dive · Ramp-up and permit-to-work'
    },
    cnc: {
      name: 'Machining & CNC',
      desc: 'Tools, feeds, dimensions',
      intro: 'The gap between the drawing and the part in your hand.',
      deep: 'Deep dive · Tool life and chatter control'
    },
    pneumatic: {
      name: 'Hydraulics & Pneumatics',
      desc: 'Cylinders, valves, pressure',
      intro: 'One air line or a drop of oil changes how everything moves.',
      deep: 'Deep dive · Circuits and pressure loss'
    },
    welding: {
      name: 'Welding & Piping',
      desc: 'Current, angle, joints',
      intro: 'Every bead carries your current and your hand angle.',
      deep: 'Deep dive · Defects and non-destructive testing'
    },
    hvac: {
      name: 'Refrigeration & HVAC',
      desc: 'Refrigerant, superheat, compressors',
      intro: 'Reading pressure and temperature from one complaint: “it isn’t cold”.',
      deep: 'Deep dive · Charging and performance testing'
    },
    quality: {
      name: 'Quality & Metrology',
      desc: 'Tolerances, gauges, inspection',
      intro: 'Between 0.01 mm and a pass stamp, what to doubt before the gauge.',
      deep: 'Deep dive · Uncertainty and MSA'
    },
    logistics: {
      name: 'Logistics & Forklifts',
      desc: 'Loading, flow, safety',
      intro: 'One aisle layout decides both throughput and accidents.',
      deep: 'Deep dive · Warehouse flow and load planning'
    },
    maintenance: {
      name: 'Maintenance & TPM',
      desc: 'Preventive, predictive, reliability',
      intro: 'The difference between fixing after a stop and knowing before it.',
      deep: 'Deep dive · Condition monitoring and failure analysis'
    },
    cad: {
      name: 'CAD & Mechanical Design',
      desc: 'Drawings, tolerances, assembly',
      intro: 'One tolerance on a drawing decides cost and whether it assembles.',
      deep: 'Deep dive · GD&T and tolerance design'
    },
    semiconductor: {
      name: 'Semiconductor & Cleanroom',
      desc: 'Particles, vacuum, process',
      intro: 'A room where one particle changes yield.',
      deep: 'Deep dive · Vacuum tools and particle control'
    },
    sensor: {
      name: 'Instrumentation & Sensors',
      desc: '4–20 mA, calibration',
      intro: 'Instruments are not trusted, they are calibrated.',
      deep: 'Deep dive · Noise and measurement error'
    },
    it: {
      name: 'IT & Networking',
      desc: 'IP, switches, outages',
      intro: 'The cable is plugged in and it still fails — narrowing it down step by step.',
      deep: 'Deep dive · VLANs and fault tracing'
    },
    data: {
      name: 'Data & AI',
      desc: 'Tables, metrics, model checks',
      intro: 'Finding the point where the numbers in a table start lying.',
      deep: 'Deep dive · Data quality and overfitting'
    },
    energy: {
      name: 'Battery & Solar ESS',
      desc: 'Cells, BMS, PV, PCS',
      intro: 'Where DC meets chemistry — one voltage decides fire risk and life.',
      deep: 'Deep dive · Thermal runaway and grid coupling'
    },
    kitchen: {
      name: 'Cooking & Food Service',
      desc: 'Stock, heat, seasoning',
      intro: 'Heat and salt as learned by hand — the part recipes leave out.',
      deep: 'Deep dive · Salinity design and hygiene'
    },
    coffee: {
      name: 'Coffee & Bakery',
      desc: 'Extraction, fermentation, heat',
      intro: 'Same beans, same machine — why every shop pulls a different shot.',
      deep: 'Deep dive · Extraction variables and fermentation'
    },
    auto: {
      name: 'Auto Repair',
      desc: 'Diagnostics, wear parts, electrics',
      intro: 'Narrowing a fault from a sound, a smell, one warning light.',
      deep: 'Deep dive · Scan tools and electrical tracing'
    },
    fire: {
      name: 'Fire Safety & Protection',
      desc: 'Detectors, suppression, escape',
      intro: 'Systems you never notice until the one moment they must work.',
      deep: 'Deep dive · Inspection and evacuation design'
    },
    construction: {
      name: 'Construction & Site Work',
      desc: 'Concrete, waterproofing, finishes',
      intro: 'What was buried early comes back later as a defect.',
      deep: 'Deep dive · Sequencing and defect response'
    },
    fun: {
      name: 'Trivia & Brain Teasers',
      desc: 'World facts, logic, warm-ups',
      intro: 'World facts and logic puzzles to warm up. Here laughs come before points.',
      deep: ''
    }
  };
  global.FQB_EN_CATS = [
    { id: 'all', label: 'All' },
    { id: 'mfg', label: 'Plant & Equipment' },
    { id: 'tech', label: 'Tech & Engineering' },
    { id: 'life', label: 'Everyday & Trades' }
  ];
})(window);
