import { system, world } from "@minecraft/server";
import {
    createRadiationZone,
    spawnMushroomCloud,
    applyExplosionShockwave,
    triggerNuclearFlash,
    createSymmetricalCrater
} from "./radiationZone.js";

export const REACTOR_ALARM_ID = "meltdown:reactor_alarm";
export const ALARMS_REG_KEY = "meltdown_alarms";

const activeAlarms = new Map();
const activeCountdowns = new Map();

function posKey(dimId, loc) {
    return `${dimId}:${Math.floor(loc.x)},${Math.floor(loc.y)},${Math.floor(loc.z)}`;
}

function distanceBetween(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function registerAlarmBlock(dimId, loc) {
    if (!dimId || !loc) return;
    const key = posKey(dimId, loc);
    if (!activeAlarms.has(key)) {
        activeAlarms.set(key, { dimensionId: dimId, x: Math.floor(loc.x), y: Math.floor(loc.y), z: Math.floor(loc.z) });
        saveAlarmsRegistry();
    }
}

export function unregisterAlarmBlock(dimId, loc) {
    if (!dimId || !loc) return;
    const key = posKey(dimId, loc);
    if (activeAlarms.delete(key)) {
        saveAlarmsRegistry();
    }
}

function saveAlarmsRegistry() {
    try {
        const list = Array.from(activeAlarms.values());
        world.setDynamicProperty(ALARMS_REG_KEY, JSON.stringify(list));
    } catch (e) { }
}

export function loadAlarmsRegistry() {
    try {
        const raw = world.getDynamicProperty(ALARMS_REG_KEY);
        if (raw) {
            const list = JSON.parse(raw);
            if (Array.isArray(list)) {
                for (const item of list) {
                    if (item && item.dimensionId && item.x !== undefined) {
                        activeAlarms.set(posKey(item.dimensionId, item), item);
                    }
                }
            }
        }
    } catch (e) { }
}

export function registerAlarmToReactor() {
    try {
        system.sendScriptEvent("radioactive_compat:register_reactor_block", JSON.stringify({
            blockId: REACTOR_ALARM_ID,
            replaces: "radioactive:reactor_casing",
            role: "alarm"
        }));
    } catch (e) { }
}

export function handleAlarmInteract(block, player) {
    if (!block || !player) return;
    registerAlarmBlock(block.dimension.id, block.location);

    const isRunningCountdown = activeCountdowns.size > 0;
    if (isRunningCountdown) {
        player.sendMessage("[Reactor Alarm] EMERGENCY: Reactor Meltdown in progress! Evacuate immediately.");
    } else {
        player.sendMessage("[Reactor Alarm] System Active. Monitoring nearby nuclear reactor core temperatures.");
    }

    try {
        player.playSound("meltdown:reactor_alarm", { volume: 0.8, pitch: 1.0 });
    } catch (e) {
        try {
            player.playSound("meltdown.reactor_alarm", { volume: 0.8, pitch: 1.0 });
        } catch (err) { }
    }
}

function scanNearbyAlarms(dim, center, radius = 12) {
    const found = [];
    const minX = Math.floor(center.x) - radius;
    const maxX = Math.floor(center.x) + radius;
    const minY = Math.max(-64, Math.floor(center.y) - 6);
    const maxY = Math.min(320, Math.floor(center.y) + 8);
    const minZ = Math.floor(center.z) - radius;
    const maxZ = Math.floor(center.z) + radius;

    for (let x = minX; x <= maxX; x++) {
        for (let y = minY; y <= maxY; y++) {
            for (let z = minZ; z <= maxZ; z++) {
                try {
                    const block = dim.getBlock({ x, y, z });
                    if (block && block.typeId === REACTOR_ALARM_ID) {
                        const entry = { dimensionId: dim.id, x, y, z };
                        found.push(entry);
                        registerAlarmBlock(dim.id, { x, y, z });
                    }
                } catch (e) { }
            }
        }
    }
    return found;
}

function getNearbyAlarms(dimId, location, maxDistance = 48) {
    const list = [];
    for (const alarm of activeAlarms.values()) {
        if (alarm.dimensionId === dimId && distanceBetween(alarm, location) <= maxDistance) {
            list.push(alarm);
        }
    }
    return list;
}

function playAlarmSoundAt(dim, location) {
    try {
        dim.playSound("meltdown:reactor_alarm", location, { volume: 1.0, pitch: 1.0 });
    } catch (e) { }
    try {
        dim.playSound("meltdown.reactor_alarm", location, { volume: 1.0, pitch: 1.0 });
    } catch (e) { }
}

function playAlarmSoundToPlayer(player) {
    try {
        player.playSound("meltdown:reactor_alarm", { volume: 1.0, pitch: 1.0 });
    } catch (e) { }
    try {
        player.playSound("meltdown.reactor_alarm", { volume: 1.0, pitch: 1.0 });
    } catch (e) { }
}

const recentDetonations = new Set();

function executeMeltdownDetonation(dim, center) {
    const k = `${dim.id}:${Math.floor(center.x)},${Math.floor(center.y)},${Math.floor(center.z)}`;
    if (recentDetonations.has(k)) return;
    recentDetonations.add(k);
    system.runTimeout(() => {
        recentDetonations.delete(k);
    }, 200);

    triggerNuclearFlash(dim, center);
    createSymmetricalCrater(dim, center, 30, 22);

    try {
        dim.createExplosion(center, 12, { breaksBlocks: false, causesFire: false });
    } catch (e) { }

    spawnMushroomCloud(dim, center);
    applyExplosionShockwave(dim, center, 60);
    createRadiationZone(dim, center);

    try {
        dim.runCommandAsync(`tellraw @a {"rawtext":[{"text":"§c[Reactor Alarm] CRITICAL MELTDOWN! Reactor core exploded."}]}`).catch(() => {});
    } catch (e) { }
}

export function initReactorAlarmSystem() {
    loadAlarmsRegistry();

    system.runTimeout(() => {
        loadAlarmsRegistry();
        registerAlarmToReactor();
    }, 40);

    system.runInterval(() => {
        registerAlarmToReactor();
    }, 200);

    system.afterEvents.scriptEventReceive.subscribe((event) => {
        if (event.id === "radioactive_event:warning_overheat") {
            try {
                const data = JSON.parse(event.message || "{}");
                const dimId = data.dimensionId ?? "minecraft:overworld";
                const panelLoc = data.panelLoc;
                if (!panelLoc) return;

                const dim = world.getDimension(dimId);
                if (!dim) return;

                let nearby = getNearbyAlarms(dimId, panelLoc, 48);
                if (nearby.length === 0) {
                    nearby = scanNearbyAlarms(dim, panelLoc, 12);
                }

                const temperature = Number(data.temperature ?? 0);
                const coolantAmount = Number(data.coolantAmount ?? 0);

                const cKey = posKey(dimId, panelLoc);
                if (coolantAmount > 0 && temperature <= 700) {
                    activeCountdowns.delete(cKey);
                }

                const shouldStartCountdown = temperature >= 900 && coolantAmount <= 0;

                if (shouldStartCountdown && !activeCountdowns.has(cKey)) {
                    activeCountdowns.set(cKey, {
                        secondsLeft: 10,
                        panelLoc,
                        dimensionId: dimId
                    });
                }

                const soundLoc = nearby.length > 0 ? { x: nearby[0].x, y: nearby[0].y, z: nearby[0].z } : panelLoc;
                playAlarmSoundAt(dim, soundLoc);

                for (const player of world.getAllPlayers()) {
                    if (player.dimension.id === dimId && distanceBetween(player.location, panelLoc) <= 64) {
                        playAlarmSoundToPlayer(player);
                    }
                }
            } catch (e) { }
        } else if (event.id === "radioactive_event:out_of_fuel") {
            try {
                const data = JSON.parse(event.message || "{}");
                const dimId = data.dimensionId ?? "minecraft:overworld";
                const panelLoc = data.panelLoc;
                if (!panelLoc) return;

                const dim = world.getDimension(dimId);
                if (!dim) return;

                const cKey = posKey(dimId, panelLoc);
                if (!activeCountdowns.has(cKey)) {
                    activeCountdowns.set(cKey, {
                        secondsLeft: 10,
                        panelLoc,
                        dimensionId: dimId
                    });
                }

                let nearby = getNearbyAlarms(dimId, panelLoc, 48);
                if (nearby.length === 0) {
                    nearby = scanNearbyAlarms(dim, panelLoc, 12);
                }

                const soundLoc = nearby.length > 0 ? { x: nearby[0].x, y: nearby[0].y, z: nearby[0].z } : panelLoc;
                playAlarmSoundAt(dim, soundLoc);

                for (const player of world.getAllPlayers()) {
                    if (player.dimension.id === dimId && distanceBetween(player.location, panelLoc) <= 64) {
                        playAlarmSoundToPlayer(player);
                        try {
                            player.onScreenDisplay.setTitle("§c§lCRITICAL MELTDOWN\n§eRods Depleted! Evacuate!");
                            player.onScreenDisplay.setActionBar("§c§l[ALARM] Reactor rods depleted! Meltdown in 10 seconds!");
                        } catch (e) { }
                    }
                }
            } catch (e) { }
        } else if (event.id === "radioactive_event:meltdown") {
            try {
                const data = JSON.parse(event.message || "{}");
                const dimId = data.dimensionId ?? "minecraft:overworld";
                const panelLoc = data.panelLoc;
                const center = data.center ?? panelLoc;
                const cKey = panelLoc ? posKey(dimId, panelLoc) : null;
                if (cKey && activeCountdowns.has(cKey)) {
                    const cd = activeCountdowns.get(cKey);
                    if (cd && cd.secondsLeft > 0) {
                        return;
                    }
                    activeCountdowns.delete(cKey);
                }
                const dim = world.getDimension(dimId);
                if (dim && center) {
                    executeMeltdownDetonation(dim, center);
                }
            } catch (e) { }
        } else if (event.id === "meltdown:detonate" || event.id === "meltdown:explode") {
            try {
                let dim = null;
                let center = null;

                if (event.sourceEntity) {
                    dim = event.sourceEntity.dimension;
                    center = {
                        x: Math.floor(event.sourceEntity.location.x),
                        y: Math.floor(event.sourceEntity.location.y),
                        z: Math.floor(event.sourceEntity.location.z)
                    };
                } else if (event.sourceBlock) {
                    dim = event.sourceBlock.dimension;
                    center = {
                        x: Math.floor(event.sourceBlock.location.x),
                        y: Math.floor(event.sourceBlock.location.y),
                        z: Math.floor(event.sourceBlock.location.z)
                    };
                }

                if (!dim) {
                    try { dim = world.getDimension("minecraft:overworld"); } catch (e) { }
                }

                const rawMsg = (event.message || "").trim();
                if (rawMsg) {
                    const parts = rawMsg.split(/\s+/);
                    if (parts.length >= 3) {
                        const refLoc = center ?? { x: 0, y: 64, z: 0 };
                        const parseCoord = (str, ref) => {
                            if (str.startsWith("~")) {
                                const offset = parseFloat(str.slice(1)) || 0;
                                return Math.floor(ref + offset);
                            }
                            const val = parseFloat(str);
                            return isNaN(val) ? Math.floor(ref) : Math.floor(val);
                        };
                        center = {
                            x: parseCoord(parts[0], refLoc.x),
                            y: parseCoord(parts[1], refLoc.y),
                            z: parseCoord(parts[2], refLoc.z)
                        };
                    }
                }

                if (!center) {
                    const alarms = Array.from(registeredAlarms.values());
                    if (alarms.length > 0) {
                        center = { x: alarms[0].x, y: alarms[0].y, z: alarms[0].z };
                        try { dim = world.getDimension(alarms[0].dimensionId); } catch (e) { }
                    } else {
                        center = { x: 0, y: 64, z: 0 };
                    }
                }

                if (dim && center) {
                    executeMeltdownDetonation(dim, center);
                }
            } catch (e) { }
        }
    });

    system.runInterval(() => {
        for (const [key, countdown] of activeCountdowns.entries()) {
            let dim = null;
            try { dim = world.getDimension(countdown.dimensionId); } catch (e) { }
            if (!dim) continue;

            let alarms = getNearbyAlarms(countdown.dimensionId, countdown.panelLoc, 48);
            if (alarms.length === 0) {
                alarms = scanNearbyAlarms(dim, countdown.panelLoc, 12);
            }

            if (alarms.length > 0) {
                for (const alarm of alarms) {
                    playAlarmSoundAt(dim, { x: alarm.x, y: alarm.y, z: alarm.z });
                    try {
                        dim.spawnParticle("minecraft:large_smoke_particle", { x: alarm.x + 0.5, y: alarm.y + 1, z: alarm.z + 0.5 });
                        dim.spawnParticle("minecraft:lava_particle", { x: alarm.x + 0.5, y: alarm.y + 1, z: alarm.z + 0.5 });
                    } catch (e) { }
                }
            } else {
                playAlarmSoundAt(dim, countdown.panelLoc);
            }

            for (const player of world.getAllPlayers()) {
                if (player.dimension.id === countdown.dimensionId && distanceBetween(player.location, countdown.panelLoc) <= 64) {
                    playAlarmSoundToPlayer(player);
                    try {
                        player.onScreenDisplay.setTitle(`§c§lCRITICAL MELTDOWN\n§eEvacuate! ${countdown.secondsLeft}s`);
                        player.onScreenDisplay.setActionBar(`§c§l[ALARM] Reactor Meltdown in ${countdown.secondsLeft} seconds!`);
                    } catch (e) { }
                }
            }

            countdown.secondsLeft -= 1;

            if (countdown.secondsLeft <= 0) {
                activeCountdowns.delete(key);
                executeMeltdownDetonation(dim, countdown.panelLoc);
            }
        }
    }, 20);
}
