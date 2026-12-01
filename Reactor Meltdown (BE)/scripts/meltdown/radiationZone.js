import { system, world, EquipmentSlot } from "@minecraft/server";

export const RADIATION_ZONES_KEY = "meltdown_rad_zones";
export const RADIATION_RADIUS = 85;
export const SHOCKWAVE_RADIUS = 50;

const ANIMAL_MUTATION_MAP = {
    "minecraft:cow": "meltdown:radioactive_cow",
    "minecraft:chicken": "meltdown:radioactive_chicken",
    "minecraft:cat": "meltdown:radioactive_cat",
    "minecraft:wolf": "meltdown:radioactive_wolf"
};

const RADIOACTIVE_ANIMALS = new Set([
    "meltdown:radioactive_cow",
    "meltdown:radioactive_chicken",
    "meltdown:radioactive_cat",
    "meltdown:radioactive_wolf"
]);

const activeZones = new Map();

function zoneKey(dimId, loc) {
    return `${dimId}:${Math.floor(loc.x)},${Math.floor(loc.y)},${Math.floor(loc.z)}`;
}

function distance2D(a, b) {
    const dx = a.x - b.x;
    const dz = a.z - b.z;
    return Math.sqrt(dx * dx + dz * dz);
}

function distance3D(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

export function saveRadiationZones() {
    try {
        const list = Array.from(activeZones.values());
        world.setDynamicProperty(RADIATION_ZONES_KEY, JSON.stringify(list));
    } catch (e) { }
}

export function loadRadiationZones() {
    try {
        const raw = world.getDynamicProperty(RADIATION_ZONES_KEY);
        if (raw) {
            const list = JSON.parse(raw);
            if (Array.isArray(list)) {
                for (const zone of list) {
                    if (zone && zone.dimensionId && zone.x !== undefined) {
                        zone.radius = Math.max(zone.radius || 0, RADIATION_RADIUS);
                        activeZones.set(zoneKey(zone.dimensionId, zone), zone);
                    }
                }
            }
        }
    } catch (e) { }
}

export function getActiveRadiationZones() {
    return activeZones;
}

export function getNearestRadiationZone(dimId, loc, maxDistance = RADIATION_RADIUS + 10) {
    let nearestKey = null;
    let nearestZone = null;
    let minDist = Infinity;
    for (const [key, zone] of activeZones.entries()) {
        if (zone.dimensionId !== dimId) continue;
        const dist = distance3D(loc, zone);
        if (dist <= maxDistance && dist < minDist) {
            minDist = dist;
            nearestKey = key;
            nearestZone = zone;
        }
    }
    return nearestZone ? { key: nearestKey, zone: nearestZone, distance: minDist } : null;
}

export function cleanseRadiationZoneGrass(dim, center) {
    if (!dim || !center) return;
    const cx = Math.floor(center.x);
    const cz = Math.floor(center.z);
    const cy = Math.floor(center.y);
    const step = 16;
    const y1 = Math.max(-64, cy - 16);
    const y2 = Math.min(320, cy + 20);
    for (let ox = -80; ox <= 80; ox += step) {
        for (let oz = -80; oz <= 80; oz += step) {
            const x1 = cx + ox;
            const z1 = cz + oz;
            const x2 = x1 + step - 1;
            const z2 = z1 + step - 1;
            try {
                dim.runCommandAsync(`fill ${x1} ${y1} ${z1} ${x2} ${y2} ${z2} grass_block [] replace meltdown:radioactive_grass []`).catch(() => {});
                dim.runCommandAsync(`fill ${x1} ${y1} ${z1} ${x2} ${y2} ${z2} grass_block 0 replace meltdown:radioactive_grass 0`).catch(() => {});
            } catch (e) { }
        }
    }
}

export function removeRadiationZone(key) {
    if (!key || !activeZones.has(key)) return false;
    const zone = activeZones.get(key);
    activeZones.delete(key);
    saveRadiationZones();
    if (zone) {
        try {
            const dim = world.getDimension(zone.dimensionId);
            if (dim) {
                cleanseRadiationZoneGrass(dim, zone);
            }
        } catch (e) { }
    }
    return true;
}

export function isWearingAntiRadiationHelmet(player) {
    try {
        if (!player || !player.isValid) return false;
        const equippable = player.getComponent("minecraft:equippable") || player.getComponent("equippable");
        if (!equippable) return false;

        let headItem = undefined;
        try {
            if (typeof EquipmentSlot !== "undefined" && EquipmentSlot && EquipmentSlot.Head) {
                headItem = equippable.getEquipment(EquipmentSlot.Head);
            }
        } catch (e) { }

        if (!headItem) {
            try {
                headItem = equippable.getEquipment("Head") || equippable.getEquipment("head") || equippable.getEquipment("slot.armor.head");
            } catch (e) { }
        }

        return headItem?.typeId === "meltdown:anti_radiation_helmet";
    } catch (e) {
        return false;
    }
}

export function isWearingFullAntiRadiationSuit(player) {
    try {
        if (!player || !player.isValid) return false;
        const equippable = player.getComponent("minecraft:equippable") || player.getComponent("equippable");
        if (!equippable) return false;

        let headItem = undefined;
        let chestItem = undefined;
        let legsItem = undefined;
        let feetItem = undefined;

        try {
            if (typeof EquipmentSlot !== "undefined" && EquipmentSlot) {
                headItem = equippable.getEquipment(EquipmentSlot.Head);
                chestItem = equippable.getEquipment(EquipmentSlot.Chest);
                legsItem = equippable.getEquipment(EquipmentSlot.Legs);
                feetItem = equippable.getEquipment(EquipmentSlot.Feet);
            }
        } catch (e) { }

        if (!headItem) {
            try {
                headItem = equippable.getEquipment("Head") || equippable.getEquipment("slot.armor.head");
                chestItem = equippable.getEquipment("Chest") || equippable.getEquipment("slot.armor.chest");
                legsItem = equippable.getEquipment("Legs") || equippable.getEquipment("slot.armor.legs");
                feetItem = equippable.getEquipment("Feet") || equippable.getEquipment("slot.armor.feet");
            } catch (e) { }
        }

        return headItem?.typeId === "meltdown:anti_radiation_helmet"
            && chestItem?.typeId === "meltdown:anti_radiation_chestplate"
            && legsItem?.typeId === "meltdown:anti_radiation_leggins"
            && feetItem?.typeId === "meltdown:anti_radiation_boots";
    } catch (e) {
        return false;
    }
}

export function isWearingFullLeatherSuit(player) {
    try {
        if (!player || !player.isValid) return false;
        const equippable = player.getComponent("minecraft:equippable") || player.getComponent("equippable");
        if (!equippable) return false;

        const head = equippable.getEquipment("Head")?.typeId;
        const chest = equippable.getEquipment("Chest")?.typeId;
        const legs = equippable.getEquipment("Legs")?.typeId;
        const feet = equippable.getEquipment("Feet")?.typeId;

        return head === "minecraft:leather_helmet"
            && chest === "minecraft:leather_chestplate"
            && legs === "minecraft:leather_leggings"
            && feet === "minecraft:leather_boots";
    } catch (e) {
        return false;
    }
}

export function triggerNuclearFlash(dim, center) {
    if (!dim || !center) return;
    for (const player of world.getAllPlayers()) {
        try {
            if (!player || !player.isValid) continue;
            if (player.dimension.id === dim.id) {
                player.camera.fade({
                    fadeTime: {
                        fadeInTime: 0.05,
                        holdTime: 0.6,
                        fadeOutTime: 1.4
                    },
                    color: { red: 1.0, green: 1.0, blue: 1.0 }
                });
            }
        } catch (e) { }
    }

    try {
        dim.runCommandAsync("camera @a fade time 0.05 0.6 1.4 color 255 255 255").catch(() => {});
    } catch (e) { }

    try {
        dim.playSound("random.explode", center, { volume: 4.0, pitch: 0.7 });
        dim.playSound("ambient.weather.thunder", center, { volume: 4.0, pitch: 0.8 });
    } catch (e) { }

    try {
        dim.spawnParticle("minecraft:huge_explosion_emitter", center);
        dim.spawnParticle("minecraft:explosion_manual", center);
    } catch (e) { }
}

export function createSymmetricalCrater(dim, center, radius = 30, depth = 22) {
    if (!dim || !center) return;
    const cx = Math.floor(center.x);
    const cy = Math.floor(center.y);
    const cz = Math.floor(center.z);

    const minX = cx - radius;
    const maxX = cx + radius;
    const minZ = cz - radius;
    const maxZ = cz + radius;
    const minY = Math.max(-64, cy - depth);
    const maxY = Math.min(320, cy + 6);

    let currentY = maxY;
    let runId = 0;
    runId = system.runInterval(() => {
        try {
            if (currentY < minY) {
                system.clearRun(runId);
                return;
            }

            const y = currentY;
            const dy = y - cy;
            let maxDistSq;
            if (dy <= 0) {
                const ratio = (y - minY) / (depth + 1);
                maxDistSq = radius * radius * Math.max(0.04, ratio);
            } else {
                maxDistSq = radius * radius;
            }

            for (let x = minX; x <= maxX; x++) {
                const dx = x - cx;
                const dx2 = dx * dx;
                for (let z = minZ; z <= maxZ; z++) {
                    const dz = z - cz;
                    const distSq = dx2 + dz * dz;

                    if (distSq > maxDistSq) continue;

                    try {
                        const block = dim.getBlock({ x, y, z });
                        if (!block || !block.isValid) continue;
                        const tid = block.typeId;
                        if (tid === "minecraft:air" || tid === "minecraft:bedrock") continue;
                        block.setType("minecraft:air");
                    } catch (e) { }
                }
            }

            currentY--;
            if (currentY < minY) {
                system.clearRun(runId);
            }
        } catch (err) {
            try { system.clearRun(runId); } catch (e) { }
        }
    }, 1);
}

export function applyExplosionShockwave(dim, center, maxDistance = SHOCKWAVE_RADIUS) {
    if (!dim || !center) return;
    let entities = [];
    try {
        entities = dim.getEntities({ location: center, maxDistance });
    } catch (e) {
        return;
    }

    for (const entity of entities) {
        try {
            if (!entity || !entity.isValid) continue;
            const loc = entity.location;
            if (!loc) continue;
            const dx = loc.x - center.x;
            const dz = loc.z - center.z;
            const dist = Math.sqrt(dx * dx + dz * dz);
            if (dist <= 0.1) continue;

            const dirX = dx / dist;
            const dirZ = dz / dist;
            const distanceRatio = Math.max(0.1, 1 - dist / maxDistance);
            const horizontalForce = Math.max(0.75, distanceRatio * 3.25);

            try {
                entity.applyKnockback({ x: dirX, z: dirZ }, horizontalForce, 0.7);
            } catch (e) {
                try {
                    entity.applyKnockback(dirX, dirZ, horizontalForce, 0.7);
                } catch (e2) {
                    try {
                        entity.applyImpulse({ x: dirX * horizontalForce, y: 0.7, z: dirZ * horizontalForce });
                    } catch (err) { }
                }
            }
        } catch (e) { }
    }
}

export function spawnMushroomCloud(dim, center) {
    if (!dim || !center) return;
    const cx = center.x;
    const cz = center.z;
    const baseY = Math.max(-63, center.y - 21);

    try {
        dim.spawnEntity("meltdown:nuclear_mushroom_cloud", { x: cx, y: baseY, z: cz });
    } catch (e) { }
}

function replaceGrassWithRadioactiveGrass(dim, center) {
    if (!dim || !center) return;
    const cx = Math.floor(center.x);
    const cz = Math.floor(center.z);
    const cy = Math.floor(center.y);
    const step = 16;
    const y1 = Math.max(-64, cy - 16);
    const y2 = Math.min(320, cy + 20);

    let offsetList = [];
    for (let ox = -80; ox <= 80; ox += step) {
        for (let oz = -80; oz <= 80; oz += step) {
            offsetList.push({ ox, oz });
        }
    }

    let idx = 0;
    let intervalId = 0;
    intervalId = system.runInterval(() => {
        try {
            const count = Math.min(4, offsetList.length - idx);
            for (let i = 0; i < count; i++) {
                const { ox, oz } = offsetList[idx++];
                const x1 = cx + ox;
                const z1 = cz + oz;
                const x2 = x1 + step - 1;
                const z2 = z1 + step - 1;

                dim.runCommandAsync(`fill ${x1} ${y1} ${z1} ${x2} ${y2} ${z2} meltdown:radioactive_grass [] replace grass_block []`).catch(() => {});
                dim.runCommandAsync(`fill ${x1} ${y1} ${z1} ${x2} ${y2} ${z2} meltdown:radioactive_grass 0 replace grass_block 0`).catch(() => {});
                dim.runCommandAsync(`fill ${x1} ${y1} ${z1} ${x2} ${y2} ${z2} meltdown:radioactive_grass [] replace grass []`).catch(() => {});
                dim.runCommandAsync(`fill ${x1} ${y1} ${z1} ${x2} ${y2} ${z2} meltdown:radioactive_grass 0 replace grass 0`).catch(() => {});

                for (let x = x1; x <= x2; x++) {
                    for (let z = z1; z <= z2; z++) {
                        for (let y = y2; y >= y1; y--) {
                            try {
                                const b = dim.getBlock({ x, y, z });
                                if (!b || !b.isValid) continue;
                                const tid = b.typeId;
                                if (tid === "minecraft:grass_block" || tid === "minecraft:grass") {
                                    b.setType("meltdown:radioactive_grass");
                                    break;
                                }
                            } catch (e) { }
                        }
                    }
                }
            }
            if (idx >= offsetList.length) {
                system.clearRun(intervalId);
            }
        } catch (e) {
            try { system.clearRun(intervalId); } catch (err) { }
        }
    }, 1);
}

function contaminateBiomeToSwamp(dim, center) {
    if (!dim || !center) return;
    const cx = Math.floor(center.x);
    const cz = Math.floor(center.z);
    const cy = Math.floor(center.y);
    const step = 16;
    const y1 = Math.max(-64, cy - 12);
    const y2 = Math.min(320, cy + 16);

    let offsetList = [];
    for (let ox = -80; ox <= 80; ox += step) {
        for (let oz = -80; oz <= 80; oz += step) {
            offsetList.push({ ox, oz });
        }
    }

    let idx = 0;
    let intervalId = 0;
    intervalId = system.runInterval(() => {
        try {
            const count = Math.min(5, offsetList.length - idx);
            for (let i = 0; i < count; i++) {
                const { ox, oz } = offsetList[idx++];
                const x1 = cx + ox;
                const z1 = cz + oz;
                const x2 = x1 + step - 1;
                const z2 = z1 + step - 1;
                dim.runCommandAsync(`fillbiome ${x1} ${y1} ${z1} ${x2} ${y2} ${z2} swamp`).catch(() => {});
            }
            if (idx >= offsetList.length) {
                system.clearRun(intervalId);
            }
        } catch (e) {
            try { system.clearRun(intervalId); } catch (err) { }
        }
    }, 1);
}

export function createRadiationZone(dim, center) {
    if (!dim || !center) return;
    const k = zoneKey(dim.id, center);
    const zoneData = {
        dimensionId: dim.id,
        x: Math.floor(center.x),
        y: Math.floor(center.y),
        z: Math.floor(center.z),
        radius: RADIATION_RADIUS,
        createdTick: system.currentTick
    };
    activeZones.set(k, zoneData);
    saveRadiationZones();

    replaceGrassWithRadioactiveGrass(dim, center);
    contaminateBiomeToSwamp(dim, center);
}

function trySpawnRadioactiveFauna(dim, center, radius, nearbyEntities) {
    try {
        let radCount = 0;
        for (const ent of nearbyEntities) {
            if (ent && ent.isValid && RADIOACTIVE_ANIMALS.has(ent.typeId)) {
                radCount++;
            }
        }
        if (radCount >= 6) return;

        const angle = Math.random() * Math.PI * 2;
        const r = 10 + Math.random() * (radius * 0.6);
        const sx = Math.floor(center.x + Math.cos(angle) * r);
        const sz = Math.floor(center.z + Math.sin(angle) * r);
        const startY = Math.min(310, Math.floor(center.y + 10));
        const stopY = Math.max(-60, Math.floor(center.y - 15));

        for (let y = startY; y >= stopY; y--) {
            const block = dim.getBlock({ x: sx, y, z: sz });
            const above = dim.getBlock({ x: sx, y: y + 1, z: sz });
            if (block && block.isValid && block.typeId !== "minecraft:air" && above && above.typeId === "minecraft:air") {
                const animalTypes = [
                    "meltdown:radioactive_cow",
                    "meltdown:radioactive_chicken",
                    "meltdown:radioactive_cat",
                    "meltdown:radioactive_wolf"
                ];
                const chosen = animalTypes[Math.floor(Math.random() * animalTypes.length)];
                dim.spawnEntity(chosen, { x: sx + 0.5, y: y + 1, z: sz + 0.5 });
                break;
            }
        }
    } catch (e) { }
}

function tickRadiationZoneEffects() {
    for (const [key, zone] of activeZones.entries()) {
        let dim = null;
        try { dim = world.getDimension(zone.dimensionId); } catch (e) { }
        if (!dim) continue;

        const center = { x: zone.x, y: zone.y, z: zone.z };

        for (const player of world.getAllPlayers()) {
            try {
                if (!player || !player.isValid) continue;
                if (player.dimension.id !== zone.dimensionId) continue;
                const loc = player.location;
                if (!loc) continue;
                const dist = distance3D(loc, center);
                if (dist > zone.radius) continue;

                const px = loc.x;
                const py = loc.y;
                const pz = loc.z;

                for (let p = 0; p < 4; p++) {
                    const ox = (Math.random() - 0.5) * 10;
                    const oy = Math.random() * 2.5;
                    const oz = (Math.random() - 0.5) * 10;
                    try {
                        dim.spawnParticle("minecraft:villager_happy", { x: px + ox, y: py + oy, z: pz + oz });
                    } catch (e) { }
                }

                if (isWearingFullAntiRadiationSuit(player)) {
                    try {
                        player.onScreenDisplay.setActionBar("§a[Hazmat Suit] Anti-Radiation Armor Active - 100% Protected");
                    } catch (e) { }
                } else if (isWearingFullLeatherSuit(player)) {
                    try {
                        player.onScreenDisplay.setActionBar("§e[Makeshift Hazmat] Leather Armor Protected");
                    } catch (e) { }
                } else {
                    try {
                        player.addEffect("poison", 60, { amplifier: 1, showParticles: false });
                        player.onScreenDisplay.setActionBar("§c[Warning] Radiation Exposure! Equip Anti-Radiation Hazmat Suit.");
                    } catch (e) { }
                }
            } catch (e) { }
        }

        let nearbyEntities = [];
        try {
            nearbyEntities = dim.getEntities({ location: center, maxDistance: zone.radius });
        } catch (e) { }

        if (Math.random() < 0.1) {
            trySpawnRadioactiveFauna(dim, center, zone.radius, nearbyEntities);
        }

        for (const ent of nearbyEntities) {
            try {
                if (!ent || !ent.isValid || ent.typeId === "minecraft:player" || ent.typeId === "minecraft:item") continue;

                if (RADIOACTIVE_ANIMALS.has(ent.typeId)) {
                    continue;
                }

                if (ANIMAL_MUTATION_MAP[ent.typeId]) {
                    if (Math.random() < 0.25) {
                        const targetId = ANIMAL_MUTATION_MAP[ent.typeId];
                        const loc = ent.location;
                        const isBaby = ent.getComponent("minecraft:is_baby") !== undefined;
                        try {
                            dim.spawnParticle("minecraft:totem_particle", loc);
                            dim.playSound("random.fizz", loc, { volume: 0.8, pitch: 0.8 });
                        } catch (e) { }
                        ent.remove();
                        try {
                            const mutated = dim.spawnEntity(targetId, loc);
                            if (isBaby && mutated) {
                                mutated.triggerEvent("minecraft:entity_born");
                            }
                        } catch (e) { }
                        continue;
                    }
                }

                ent.addEffect("poison", 60, { amplifier: 1, showParticles: false });
            } catch (e) { }
        }
    }
}

export function isPlayerInRadiationZone(player) {
    try {
        if (!player || !player.isValid) return false;
        const loc = player.location;
        if (!loc) return false;
        const pDim = player.dimension.id;
        for (const zone of activeZones.values()) {
            if (zone.dimensionId !== pDim) continue;
            const dist = distance3D(loc, zone);
            if (dist <= zone.radius) {
                return true;
            }
        }
        return false;
    } catch (e) {
        return false;
    }
}

export function initRadiationZoneLoop() {
    loadRadiationZones();

    system.runTimeout(() => {
        loadRadiationZones();
    }, 40);

    system.runInterval(() => {
        tickRadiationZoneEffects();
    }, 30);
}