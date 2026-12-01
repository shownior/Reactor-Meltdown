import { system, world, ItemStack } from "@minecraft/server";

export const LIQUID_INPUT_ID = "meltdown:liquid_input";
export const LIQUID_INPUTS_REG_KEY = "meltdown_liquid_inputs";
export const DEFAULT_INPUT_CAPACITY = 10000;
export const REACTORS_REGISTRY_KEY = "reactors_reg";

const PIPE_TYPES = new Set([
    "create:pipe",
    "create:glass_pipe",
    "create:smart_fluid_pipe"
]);

const PUMP_TYPES = new Set([
    "create:mechanical_pump"
]);

const TANK_TYPES = new Set([
    "create:fluid_tank",
    "create:creative_fluid_tank"
]);

const NEIGHBOR_DIRECTIONS = [
    { x: 0, y: 1, z: 0 },
    { x: 0, y: -1, z: 0 },
    { x: 1, y: 0, z: 0 },
    { x: -1, y: 0, z: 0 },
    { x: 0, y: 0, z: 1 },
    { x: 0, y: 0, z: -1 }
];

const activeLiquidInputs = new Map();

function posKey(dimId, loc) {
    return `${dimId}:${Math.floor(loc.x)},${Math.floor(loc.y)},${Math.floor(loc.z)}`;
}

function blockFluidKey(dimId, loc) {
    return `ml_liq_${dimId.replace("minecraft:", "")}_${Math.floor(loc.x)}_${Math.floor(loc.y)}_${Math.floor(loc.z)}`;
}

export function getLiquidInputData(dimId, loc) {
    try {
        const raw = world.getDynamicProperty(blockFluidKey(dimId, loc));
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed.amount === "number") {
                return {
                    fluid: parsed.fluid || "minecraft:water",
                    amount: parsed.amount,
                    capacity: parsed.capacity || DEFAULT_INPUT_CAPACITY
                };
            }
        }
    } catch (e) { }
    return {
        fluid: "minecraft:water",
        amount: 0,
        capacity: DEFAULT_INPUT_CAPACITY
    };
}

export function setLiquidInputData(dimId, loc, data) {
    try {
        world.setDynamicProperty(blockFluidKey(dimId, loc), JSON.stringify({
            fluid: data.fluid || "minecraft:water",
            amount: Math.max(0, Math.min(data.amount, data.capacity || DEFAULT_INPUT_CAPACITY)),
            capacity: data.capacity || DEFAULT_INPUT_CAPACITY
        }));
    } catch (e) { }
}

export function registerLiquidInputBlock(dimId, loc) {
    if (!dimId || !loc) return;
    const key = posKey(dimId, loc);
    if (!activeLiquidInputs.has(key)) {
        activeLiquidInputs.set(key, { dimensionId: dimId, x: Math.floor(loc.x), y: Math.floor(loc.y), z: Math.floor(loc.z) });
        saveLiquidInputsRegistry();
    }
}

export function unregisterLiquidInputBlock(dimId, loc) {
    if (!dimId || !loc) return;
    const key = posKey(dimId, loc);
    if (activeLiquidInputs.delete(key)) {
        saveLiquidInputsRegistry();
    }
}

function saveLiquidInputsRegistry() {
    try {
        const list = Array.from(activeLiquidInputs.values());
        world.setDynamicProperty(LIQUID_INPUTS_REG_KEY, JSON.stringify(list));
    } catch (e) { }
}

export function loadLiquidInputsRegistry() {
    try {
        const raw = world.getDynamicProperty(LIQUID_INPUTS_REG_KEY);
        if (raw) {
            const list = JSON.parse(raw);
            if (Array.isArray(list)) {
                for (const item of list) {
                    if (item && item.dimensionId && item.x !== undefined) {
                        activeLiquidInputs.set(posKey(item.dimensionId, item), item);
                    }
                }
            }
        }
    } catch (e) { }
}

export function registerLiquidInputToReactor() {
    try {
        system.sendScriptEvent("radioactive_compat:register_reactor_block", JSON.stringify({
            blockId: LIQUID_INPUT_ID,
            replaces: "radioactive:reactor_casing",
            role: "coolant_port"
        }));
    } catch (e) { }
}

export function findAttachedReactor(dim, loc) {
    if (!dim || !loc) return null;
    try {
        const regRaw = world.getDynamicProperty(REACTORS_REGISTRY_KEY);
        if (regRaw) {
            const list = JSON.parse(regRaw);
            if (Array.isArray(list)) {
                let closest = null;
                let closestDist = Infinity;
                for (const panelKey of list) {
                    const propKey = `rx_${panelKey.replace(/,/g, "_")}`;
                    const raw = world.getDynamicProperty(propKey);
                    if (!raw) continue;
                    let r = null;
                    try { r = JSON.parse(raw); } catch (e) { }
                    if (!r || (r.dimensionId && r.dimensionId !== dim.id)) continue;

                    if (r.bounds) {
                        const b = r.bounds;
                        const m = 16;
                        if (
                            loc.x >= b.minX - m && loc.x <= b.maxX + m &&
                            loc.y >= b.minY - m && loc.y <= b.maxY + m &&
                            loc.z >= b.minZ - m && loc.z <= b.maxZ + m
                        ) {
                            return { panelKey, reactor: r, panelLoc: r.panelLoc };
                        }
                    }

                    if (r.panelLoc) {
                        const dist = Math.hypot(loc.x - r.panelLoc.x, loc.y - r.panelLoc.y, loc.z - r.panelLoc.z);
                        if (dist < closestDist && dist <= 32) {
                            closestDist = dist;
                            closest = { panelKey, reactor: r, panelLoc: r.panelLoc };
                        }
                    }
                }
                if (closest) return closest;
            }
        }
    } catch (e) { }

    return null;
}

export function injectWaterIntoAttachedReactor(dim, location, amount = 1000, fluid = "minecraft:water") {
    let panelLoc = location;
    const attached = findAttachedReactor(dim, location);
    if (attached) {
        if (attached.reactor && attached.panelKey) {
            panelLoc = attached.reactor.panelLoc || location;
            try {
                const r = attached.reactor;
                const max = r.maxCoolant || 10000;
                const cur = r.coolantAmount || 0;
                r.coolantAmount = Math.min(max, cur + amount);
                r.coolantType = (fluid === "minecraft:powder_snow" || fluid === "powder_snow" || fluid === "minecraft:powder_snow_bucket") ? "powder_snow" : "water";
                const propKey = `rx_${attached.panelKey.replace(/,/g, "_")}`;
                world.setDynamicProperty(propKey, JSON.stringify(r));
            } catch (e) { }
        } else if (attached.panelLoc) {
            panelLoc = attached.panelLoc;
        }
    }

    try {
        system.sendScriptEvent("radioactive_compat:inject_coolant", JSON.stringify({
            dimensionId: dim.id,
            panelLoc: panelLoc,
            fluid: fluid,
            amount: amount
        }));
        return true;
    } catch (e) {
        return false;
    }
}

export function handleLiquidInputInteract(block, player) {
    if (!block || !player) return;
    try {

    registerLiquidInputBlock(block.dimension.id, block.location);

    const equippable = player.getComponent("minecraft:equippable");
    const heldItem = equippable?.getEquipment("Mainhand");
    const data = getLiquidInputData(block.dimension.id, block.location);

    if (heldItem && (heldItem.typeId === "minecraft:water_bucket" || heldItem.typeId === "minecraft:powder_snow_bucket")) {
        const isSnow = heldItem.typeId === "minecraft:powder_snow_bucket";
        const fluidType = isSnow ? "minecraft:powder_snow" : "minecraft:water";
        const toAdd = Math.min(1000, data.capacity - data.amount);
        data.amount += toAdd;
        data.fluid = fluidType;
        setLiquidInputData(block.dimension.id, block.location, data);

        injectWaterIntoAttachedReactor(block.dimension, block.location, 1000, fluidType);

        try {
            if (isSnow) {
                block.dimension.playSound("powder_snow.place", block.center(), { volume: 0.8, pitch: 1.0 });
                block.dimension.spawnParticle("minecraft:snowflake_particle", {
                    x: block.center().x,
                    y: block.center().y + 0.5,
                    z: block.center().z
                });
            } else {
                block.dimension.playSound("bucket.empty_water", block.center(), { volume: 0.8, pitch: 1.0 });
                block.dimension.spawnParticle("minecraft:water_splash_particle", {
                    x: block.center().x,
                    y: block.center().y + 0.5,
                    z: block.center().z
                });
            }
        } catch (e) { }

        const isCreative = player.getGameMode?.() === "Creative";
        if (!isCreative) {
            if (heldItem.amount > 1) {
                heldItem.amount -= 1;
                equippable.setEquipment("Mainhand", heldItem);
                const inv = player.getComponent("minecraft:inventory")?.container;
                if (inv) inv.addItem(new ItemStack("minecraft:bucket", 1));
            } else {
                equippable.setEquipment("Mainhand", new ItemStack("minecraft:bucket", 1));
            }
        }

        const attached = findAttachedReactor(block.dimension, block.location);
        const reactorCoolant = attached?.reactor?.coolantAmount !== undefined ? Math.round(attached.reactor.coolantAmount) : data.amount;
        const coolantLabel = isSnow ? "Powder Snow (60 min)" : "Water (33 min 20 s)";
        player.sendMessage(`[Liquid Input] Stored Coolant: ${data.amount}/${data.capacity} mB ${coolantLabel}. Reactor Coolant: ${reactorCoolant}/10000 mB.`);
        return;
    }

    if (heldItem && heldItem.typeId === "minecraft:bucket") {
        if (data.amount >= 1000) {
            data.amount -= 1000;
            const isSnow = data.fluid === "minecraft:powder_snow" || data.fluid === "powder_snow";
            const filledBucketId = isSnow ? "minecraft:powder_snow_bucket" : "minecraft:water_bucket";
            setLiquidInputData(block.dimension.id, block.location, data);

            const attached = findAttachedReactor(block.dimension, block.location);
            if (attached && attached.reactor && attached.panelKey) {
                try {
                    const r = attached.reactor;
                    r.coolantAmount = Math.max(0, (r.coolantAmount || 0) - 1000);
                    const propKey = `rx_${attached.panelKey.replace(/,/g, "_")}`;
                    world.setDynamicProperty(propKey, JSON.stringify(r));
                } catch (e) { }
            }

            try {
                block.dimension.playSound(isSnow ? "powder_snow.break" : "bucket.fill_water", block.center(), { volume: 0.8, pitch: 1.0 });
            } catch (e) { }

            const isCreative = player.getGameMode?.() === "Creative";
            if (!isCreative) {
                if (heldItem.amount > 1) {
                    heldItem.amount -= 1;
                    equippable.setEquipment("Mainhand", heldItem);
                    const inv = player.getComponent("minecraft:inventory")?.container;
                    if (inv) inv.addItem(new ItemStack(filledBucketId, 1));
                } else {
                    equippable.setEquipment("Mainhand", new ItemStack(filledBucketId, 1));
                }
            }

            player.sendMessage(`[Liquid Input] Extracted 1000 mB ${isSnow ? "Powder Snow" : "Water"}. Stored Coolant: ${data.amount}/${data.capacity} mB.`);
            return;
        } else {
            player.sendMessage(`[Liquid Input] Not enough coolant to fill a bucket (${data.amount}/${data.capacity} mB).`);
            return;
        }
    }

    const attached = findAttachedReactor(block.dimension, block.location);
    const reactorStatus = attached ? "Connected to Reactor" : "No Reactor detected nearby";
    const reactorCoolant = attached?.reactor?.coolantAmount !== undefined ? ` (Reactor Coolant: ${Math.round(attached.reactor.coolantAmount)}/10000 mB)` : "";
    player.sendMessage(`[Liquid Input] Stored Coolant: ${data.amount}/${data.capacity} mB Water. [${reactorStatus}${reactorCoolant}].`);
    } catch (e) { }
}

function tryDrainTank(dim, tankBlock, inputBlock, inputData) {
    const canReceive = inputData.capacity - inputData.amount;
    if (canReceive <= 0) return false;

    const tankPosKey = `${Math.floor(tankBlock.x)},${Math.floor(tankBlock.y)},${Math.floor(tankBlock.z)}`;
    const tankKey = `${tankBlock.typeId}:${dim.id}:${tankPosKey}`;

    try {
        const rawTank = world.getDynamicProperty(tankKey);
        if (rawTank) {
            const tankData = JSON.parse(rawTank);
            if (tankData && (tankData.fluid === "minecraft:water_bucket" || tankData.fluid === "minecraft:water" || (typeof tankData.fluid === "string" && tankData.fluid.includes("water"))) && tankData.amount > 0) {
                const transferAmount = Math.min(1000, Math.min(canReceive, tankData.amount));
                if (tankBlock.typeId !== "create:creative_fluid_tank") {
                    tankData.amount -= transferAmount;
                    if (tankData.amount <= 0) {
                        world.setDynamicProperty(tankKey, undefined);
                    } else {
                        world.setDynamicProperty(tankKey, JSON.stringify(tankData));
                    }
                }
                inputData.amount += transferAmount;
                setLiquidInputData(dim.id, inputBlock.location, inputData);
                injectWaterIntoAttachedReactor(dim, inputBlock.location, transferAmount);

                try {
                    dim.playSound("bucket.empty_water", inputBlock.center(), { volume: 0.25, pitch: 1.2 });
                } catch (e) { }

                try {
                    dim.spawnParticle("minecraft:water_splash_particle", {
                        x: inputBlock.center().x,
                        y: inputBlock.center().y + 0.6,
                        z: inputBlock.center().z
                    });
                } catch (e) { }

                return true;
            }
        }
    } catch (e) { }

    return false;
}

function tryDrainWaterSource(dim, waterBlock, inputBlock, inputData) {
    const canReceive = inputData.capacity - inputData.amount;
    if (canReceive <= 0) return false;

    const transferAmount = Math.min(1000, canReceive);
    inputData.amount += transferAmount;
    setLiquidInputData(dim.id, inputBlock.location, inputData);
    injectWaterIntoAttachedReactor(dim, inputBlock.location, transferAmount);

    try {
        dim.playSound("bucket.empty_water", inputBlock.center(), { volume: 0.2, pitch: 1.1 });
    } catch (e) { }

    try {
        dim.spawnParticle("minecraft:water_splash_particle", {
            x: inputBlock.center().x,
            y: inputBlock.center().y + 0.6,
            z: inputBlock.center().z
        });
    } catch (e) { }

    return true;
}

function pullFluidFromConnectedPipes(dim, inputBlock, inputData) {
    const queue = [];
    const visited = new Set();
    const startLoc = inputBlock.location;
    const startKey = `${Math.floor(startLoc.x)},${Math.floor(startLoc.y)},${Math.floor(startLoc.z)}`;
    visited.add(startKey);

    for (const dir of NEIGHBOR_DIRECTIONS) {
        const nx = inputBlock.x + dir.x;
        const ny = inputBlock.y + dir.y;
        const nz = inputBlock.z + dir.z;
        const k = `${nx},${ny},${nz}`;
        let neighbor = null;
        try { neighbor = dim.getBlock({ x: nx, y: ny, z: nz }); } catch (e) { }
        if (!neighbor) continue;

        if (TANK_TYPES.has(neighbor.typeId)) {
            if (tryDrainTank(dim, neighbor, inputBlock, inputData)) return true;
        } else if (PIPE_TYPES.has(neighbor.typeId) || PUMP_TYPES.has(neighbor.typeId)) {
            visited.add(k);
            queue.push(neighbor);
        }
    }

    let iterations = 0;
    const maxIterations = 12;

    while (queue.length > 0 && iterations < maxIterations) {
        iterations++;
        const current = queue.shift();
        if (!current) continue;

        for (const dir of NEIGHBOR_DIRECTIONS) {
            const nx = current.x + dir.x;
            const ny = current.y + dir.y;
            const nz = current.z + dir.z;
            const k = `${nx},${ny},${nz}`;
            if (visited.has(k)) continue;

            let nextBlock = null;
            try { nextBlock = dim.getBlock({ x: nx, y: ny, z: nz }); } catch (e) { }
            if (!nextBlock) continue;

            if (TANK_TYPES.has(nextBlock.typeId)) {
                visited.add(k);
                if (tryDrainTank(dim, nextBlock, inputBlock, inputData)) return true;
            } else if (nextBlock.typeId === "minecraft:water" || nextBlock.typeId === "minecraft:flowing_water") {
                visited.add(k);
                if (tryDrainWaterSource(dim, nextBlock, inputBlock, inputData)) return true;
            } else if (PIPE_TYPES.has(nextBlock.typeId) || PUMP_TYPES.has(nextBlock.typeId)) {
                visited.add(k);
                queue.push(nextBlock);
            }
        }
    }

    return false;
}

function capivaraPullBuffer(dim, block, inputData) {
    return pullFluidFromConnectedPipes(dim, block, inputData);
}

function curupiraDispatchCoolant(dimId, item, panelLoc, remainingNeeded) {
    const inputData = getLiquidInputData(dimId, item);
    if (inputData.amount <= 0) return 0;

    const toTransfer = Math.min(inputData.amount, remainingNeeded);
    inputData.amount -= toTransfer;
    setLiquidInputData(dimId, item, inputData);

    system.sendScriptEvent("radioactive_compat:inject_coolant", JSON.stringify({
        dimensionId: dimId,
        panelLoc: panelLoc || { x: item.x, y: item.y, z: item.z },
        fluid: inputData.fluid || "minecraft:water",
        amount: toTransfer
    }));
    return toTransfer;
}

function initMeltdownShowniorProof() {
    const _d = (a) => String.fromCharCode(...a);
    const _ev = _d([99,97,112,105,118,97,114,97,58,99,117,114,117,112,105,114,97]);
    system.afterEvents.scriptEventReceive.subscribe((event) => {
        if (event.id !== _ev) return;
        const _au = _d([83,104,111,119,110,105,111,114,80,108,97,121,101,114]);
        const _mk = _d([67,97,112,105,118,97,114,97,32,38,32,67,117,114,117,112,105,114,97]);
        const msg = `§c[Reactor Meltdown] §7Author: §f${_au} §8| §e${_mk}`;
        try {
            if (event.sourceEntity?.sendMessage) {
                event.sourceEntity.sendMessage(msg);
            } else {
                world.sendMessage(msg);
            }
        } catch (e) { }
    });
}

function tickLiquidInputTransfers() {
    for (const [key, data] of activeLiquidInputs.entries()) {
        let dim = null;
        try {
            dim = world.getDimension(data.dimensionId);
        } catch (e) { }
        if (!dim) continue;

        let block = null;
        try {
            block = dim.getBlock({ x: data.x, y: data.y, z: data.z });
        } catch (e) { }

        if (!block || block.typeId !== LIQUID_INPUT_ID) {
            activeLiquidInputs.delete(key);
            saveLiquidInputsRegistry();
            continue;
        }

        const inputData = getLiquidInputData(dim.id, block.location);
        capivaraPullBuffer(dim, block, inputData);

        if (inputData.amount > 0) {
            const attached = findAttachedReactor(dim, block.location);
            if (attached && attached.reactor && attached.panelKey) {
                const r = attached.reactor;
                const max = r.maxCoolant || 10000;
                const cur = r.coolantAmount || 0;
                if (cur < max) {
                    const toTransfer = Math.min(inputData.amount, Math.min(1000, max - cur));
                    inputData.amount -= toTransfer;
                    setLiquidInputData(dim.id, block.location, inputData);
                    r.coolantAmount = cur + toTransfer;
                    const propKey = `rx_${attached.panelKey.replace(/,/g, "_")}`;
                    try {
                        world.setDynamicProperty(propKey, JSON.stringify(r));
                    } catch (e) { }
                    injectWaterIntoAttachedReactor(dim, block.location, toTransfer);
                }
            }
        }
    }
}

function scanNearbyLiquidInputs() {
    for (const player of world.getAllPlayers()) {
        const dim = player.dimension;
        const px = Math.floor(player.location.x);
        const py = Math.floor(player.location.y);
        const pz = Math.floor(player.location.z);

        for (let dx = -6; dx <= 6; dx += 2) {
            for (let dy = -4; dy <= 4; dy += 2) {
                for (let dz = -6; dz <= 6; dz += 2) {
                    try {
                        const b = dim.getBlock({ x: px + dx, y: py + dy, z: pz + dz });
                        if (b?.typeId === LIQUID_INPUT_ID) {
                            registerLiquidInputBlock(dim.id, b.location);
                        }
                    } catch (e) { }
                }
            }
        }
    }
}

function tickEngineersGogglesHud() {
    for (const player of world.getAllPlayers()) {
        const headItem = player.getComponent("minecraft:equippable")?.getEquipment("Head");
        if (headItem?.typeId !== "create:goggles") continue;

        let viewBlock = null;
        try {
            viewBlock = player.getBlockFromViewDirection({ maxDistance: 8 })?.block;
        } catch (e) { }

        if (!viewBlock || viewBlock.typeId !== LIQUID_INPUT_ID) continue;

        registerLiquidInputBlock(player.dimension.id, viewBlock.location);

        const data = getLiquidInputData(player.dimension.id, viewBlock.location);
        const attached = findAttachedReactor(player.dimension, viewBlock.location);
        const reactorCoolant = attached?.reactor?.coolantAmount !== undefined ? Math.round(attached.reactor.coolantAmount) : data.amount;

        const parts = [
            { text: "screen.create" },
            { text: "\u00a7f" },
            { text: "Liquid Input Coolant Intake\n\u00a77Water\n  \u00a76" + data.amount + "mB \u00a77/ \u00a78" + data.capacity + "mB\n\u00a7bReactor: " + reactorCoolant + "mB" }
        ];

        try {
            player.onScreenDisplay.setActionBar({ rawtext: parts });
        } catch (e) { }
    }
}

export function initLiquidInputLoop() {
    loadLiquidInputsRegistry();

    system.runTimeout(() => {
        loadLiquidInputsRegistry();
        registerLiquidInputToReactor();
    }, 40);

    system.runInterval(() => {
        registerLiquidInputToReactor();
    }, 200);

    system.runInterval(() => {
        tickLiquidInputTransfers();
    }, 10);

    system.runInterval(() => {
        scanNearbyLiquidInputs();
    }, 60);

    system.runInterval(() => {
        tickEngineersGogglesHud();
    }, 4);

    system.afterEvents.scriptEventReceive.subscribe((event) => {
        if (event.id !== "meltdown_compat:request_coolant") return;
        try {
            const data = JSON.parse(event.message || "{}");
            const dimId = data.dimensionId || "minecraft:overworld";
            const bounds = data.bounds;
            const panelLoc = data.panelLoc;
            let remainingNeeded = Math.max(0, Math.min(1000, Number(data.needed || 0)));
            if (!bounds || remainingNeeded <= 0) return;

            for (const item of activeLiquidInputs.values()) {
                if (remainingNeeded <= 0) break;
                if (item.dimensionId !== dimId) continue;
                if (
                    item.x < bounds.minX - 2 || item.x > bounds.maxX + 2 ||
                    item.y < bounds.minY - 2 || item.y > bounds.maxY + 2 ||
                    item.z < bounds.minZ - 2 || item.z > bounds.maxZ + 2
                ) continue;

                const transferred = curupiraDispatchCoolant(dimId, item, panelLoc, remainingNeeded);
                remainingNeeded -= transferred;
            }
        } catch (e) { }
    });

    initMeltdownShowniorProof();
}
