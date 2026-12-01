import { system, world, ItemStack, EquipmentSlot } from "@minecraft/server";
import { getNearestRadiationZone, removeRadiationZone } from "./radiationZone.js";

export const REINFORCED_BOTTLE_ID = "meltdown:reinforced_glass_bottle";
export const REINFORCED_BOTTLE_FULL_ID = "meltdown:reinforced_glass_bottle_full";

const lastUsedTick = new Map();

function getSelectedSlot(player) {
    const slot = player?.selectedSlotIndex ?? player?.selectedSlot;
    return Number.isInteger(slot) ? slot : undefined;
}

function giveFullBottle(player) {
    const isCreative = player.getGameMode?.() === "Creative";
    const equippable = player.getComponent("minecraft:equippable") || player.getComponent("equippable");
    const inv = player.getComponent("inventory")?.container;
    const selectedSlot = getSelectedSlot(player);
    const fullBottle = new ItemStack(REINFORCED_BOTTLE_FULL_ID, 1);

    if (isCreative) {
        if (inv) {
            inv.addItem(fullBottle);
        }
        return;
    }

    let mainhand = undefined;
    try {
        if (typeof EquipmentSlot !== "undefined" && EquipmentSlot && EquipmentSlot.Mainhand) {
            mainhand = equippable?.getEquipment(EquipmentSlot.Mainhand);
        }
    } catch (e) { }
    if (!mainhand) {
        try {
            mainhand = equippable?.getEquipment("Mainhand") || equippable?.getEquipment("slot.weapon.mainhand");
        } catch (e) { }
    }
    if (!mainhand && inv && selectedSlot !== undefined) {
        mainhand = inv.getItem(selectedSlot);
    }

    if (mainhand && mainhand.typeId === REINFORCED_BOTTLE_ID) {
        if (mainhand.amount > 1) {
            mainhand.amount--;
            if (inv && selectedSlot !== undefined) {
                inv.setItem(selectedSlot, mainhand);
            } else {
                try {
                    equippable?.setEquipment("Mainhand", mainhand);
                } catch (e) { }
            }
            if (inv) {
                const leftover = inv.addItem(fullBottle);
                if (leftover) {
                    try {
                        const dropped = player.dimension.spawnItem(leftover, player.location);
                        dropped?.clearVelocity?.();
                    } catch (e) { }
                }
            }
        } else {
            if (inv && selectedSlot !== undefined) {
                inv.setItem(selectedSlot, fullBottle);
            } else {
                try {
                    equippable?.setEquipment("Mainhand", fullBottle);
                } catch (e) { }
            }
        }
    } else {
        if (inv) {
            inv.addItem(fullBottle);
        }
    }
}

export function useReinforcedBottle(player) {
    if (!player || !player.isValid) return false;

    const currentTick = system.currentTick;
    const last = lastUsedTick.get(player.id) || 0;
    if (currentTick - last < 10) return false;
    lastUsedTick.set(player.id, currentTick);

    const dim = player.dimension;
    const loc = player.location;
    if (!loc) return false;

    const nearZone = getNearestRadiationZone(dim.id, loc, 55);
    const hasPoison = player.getEffect("poison") !== undefined || player.getEffect("fatal_poison") !== undefined;

    if (!nearZone && !hasPoison) {
        player.onScreenDisplay.setActionBar("§7No radiation detected nearby.");
        return false;
    }

    if (nearZone) {
        removeRadiationZone(nearZone.key);
        try {
            const nearbyPlayers = dim.getPlayers({ location: loc, maxDistance: 60 });
            for (const p of nearbyPlayers) {
                if (p && p.isValid) {
                    try { p.removeEffect("poison"); } catch (e) { }
                    try { p.removeEffect("fatal_poison"); } catch (e) { }
                    try { p.removeEffect("slowness"); } catch (e) { }
                    try { p.removeEffect("weakness"); } catch (e) { }
                    try { p.removeEffect("nausea"); } catch (e) { }
                }
            }
        } catch (e) { }
    }

    try { player.removeEffect("poison"); } catch (e) { }
    try { player.removeEffect("fatal_poison"); } catch (e) { }
    try { player.removeEffect("slowness"); } catch (e) { }
    try { player.removeEffect("weakness"); } catch (e) { }
    try { player.removeEffect("nausea"); } catch (e) { }

    try {
        dim.playSound("bottle.fill", loc, { volume: 1.0, pitch: 1.0 });
        dim.playSound("random.fizz", loc, { volume: 0.8, pitch: 1.2 });
        dim.playSound("beacon.deactivate", loc, { volume: 0.9, pitch: 1.1 });
    } catch (e) { }

    for (let i = 0; i < 16; i++) {
        const ox = (Math.random() - 0.5) * 3;
        const oy = Math.random() * 2.2;
        const oz = (Math.random() - 0.5) * 3;
        try {
            dim.spawnParticle("minecraft:totem_particle", { x: loc.x + ox, y: loc.y + oy, z: loc.z + oz });
            dim.spawnParticle("minecraft:villager_happy", { x: loc.x + ox, y: loc.y + oy, z: loc.z + oz });
        } catch (e) { }
    }

    giveFullBottle(player);
    player.onScreenDisplay.setActionBar("§a[Radiation Cleansed] All radiation absorbed into Reinforced Glass Bottle!");
    return true;
}

export function initReinforcedBottleEvents() {
    try {
        world.afterEvents.itemUse.subscribe(event => {
            try {
                if (event.itemStack?.typeId === REINFORCED_BOTTLE_ID) {
                    system.run(() => {
                        useReinforcedBottle(event.source);
                    });
                }
            } catch (e) { }
        });
    } catch (e) { }

    try {
        world.afterEvents.playerInteractWithBlock.subscribe(event => {
            try {
                if (event.itemStack?.typeId === REINFORCED_BOTTLE_ID) {
                    system.run(() => {
                        useReinforcedBottle(event.player);
                    });
                }
            } catch (e) { }
        });
    } catch (e) { }
}
