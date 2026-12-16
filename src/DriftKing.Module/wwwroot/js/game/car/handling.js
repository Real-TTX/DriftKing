// Driving preferences are local to the driver. CarSpec still defines the car's power, weight, grip and steering lock.
export const HANDLING_DEFAULTS = Object.freeze({
    assist: 0.5,
    steeringRate: 0.5,
    brakeBias: 0.64,
    diffLock: 0.75,
    handbrakeForce: 0.75,
    engineBrake: 0.5,
    simulation: 0.25,
});

export const HANDLING_PRESETS = [
    {
        id: 'arcade', title: 'Arcade',
        description: 'Sanfte Lenkung und viel Hilfe beim Abfangen.',
        values: { assist: 0.9, steeringRate: 0.35, brakeBias: 0.66, diffLock: 0.45, handbrakeForce: 0.6, engineBrake: 0.35, simulation: 0 },
    },
    {
        id: 'street', title: 'Street',
        description: 'Ausgewogen für Straße und schnelle Kurven.',
        values: HANDLING_DEFAULTS,
    },
    {
        id: 'drift', title: 'Drift',
        description: 'Starke Sperre und schnelle Richtungswechsel.',
        values: { assist: 0.65, steeringRate: 0.8, brakeBias: 0.58, diffLock: 1, handbrakeForce: 0.95, engineBrake: 0.65, simulation: 0.55 },
    },
    {
        id: 'sim', title: 'Simulation',
        description: 'Selbst gegenlenken, Reifen auf Temperatur halten.',
        values: { assist: 0, steeringRate: 0.7, brakeBias: 0.6, diffLock: 0.85, handbrakeForce: 0.85, engineBrake: 0.85, simulation: 1 },
    },
];

export const HANDLING_SLIDERS = [
    { key: 'assist', label: 'Gegenlenkhilfe', hint: 'Fängt das ausbrechende Heck ab.', min: 0, max: 1, step: 0.05 },
    { key: 'steeringRate', label: 'Lenktempo', hint: 'Höher für schnelles Umsetzen, niedriger für feinere Korrekturen.', min: 0, max: 1, step: 0.05 },
    { key: 'brakeBias', label: 'Bremskraft vorn', hint: 'Mehr vorn stabilisiert, mehr hinten erleichtert das Eindrehen.', min: 0.5, max: 0.75, step: 0.01 },
    { key: 'diffLock', label: 'Differenzialsperre', hint: 'Mehr Sperre bringt beim Herausbeschleunigen beide Hinterräder zum Rutschen.', min: 0, max: 1, step: 0.05 },
    { key: 'handbrakeForce', label: 'Handbremse', hint: 'Bestimmt, wie stark die Hinterräder blockieren.', min: 0.2, max: 1, step: 0.05 },
    { key: 'engineBrake', label: 'Motorbremse', hint: 'Mehr Verzögerung beim Gaswegnehmen belastet die Vorderachse.', min: 0, max: 1, step: 0.05 },
    { key: 'simulation', label: 'Simulation', hint: 'Weniger Stabilisierung, mehr Einfluss von Radlast und Reifentemperatur (ideal 70–95 °C).', min: 0, max: 1, step: 0.05 },
];

export function handlingPreset(settings) {
    return HANDLING_PRESETS.find(({ values }) => HANDLING_SLIDERS.every(({ key }) => values[key] === settings[key]))?.id ?? 'custom';
}

/** Clamp old or malformed saved settings once per change, outside the 120 Hz physics loop. */
export function readHandling(source) {
    const values = {};
    for (const { key, min, max } of HANDLING_SLIDERS) {
        const value = source[key];
        values[key] = Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : HANDLING_DEFAULTS[key];
    }
    return values;
}
