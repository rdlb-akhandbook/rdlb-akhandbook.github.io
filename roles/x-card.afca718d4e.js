

// each unit's extra facts (LANE page, main class) onto its card
(CARDS || []).forEach(c => Object.assign(c, (window.AFK_FACTS || {})[c.name] || {}));
