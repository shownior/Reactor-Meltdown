import { system, world } from "@minecraft/server";
import {
    handleLiquidInputInteract,
    registerLiquidInputBlock,
    unregisterLiquidInputBlock,
    initLiquidInputLoop,
    LIQUID_INPUT_ID
} from "./liquidInput.js";
import {
    handleAlarmInteract,
    registerAlarmBlock,
    unregisterAlarmBlock,
    initReactorAlarmSystem,
    REACTOR_ALARM_ID
} from "./reactorAlarm.js";
import {
    initRadiationZoneLoop
} from "./radiationZone.js";
import {
    initReinforcedBottleEvents
} from "./reinforcedBottle.js";

try {
    initLiquidInputLoop();
} catch (e) { }

try {
    initReactorAlarmSystem();
} catch (e) { }

try {
    initRadiationZoneLoop();
} catch (e) { }

try {
    initReinforcedBottleEvents();
} catch (e) { }

system.beforeEvents.startup.subscribe(data => {
    try {
        data.blockComponentRegistry.registerCustomComponent("meltdown:liquid_input_interact", {
            beforeOnPlayerPlace: event => {
                registerLiquidInputBlock(event.block.dimension.id, event.block.location);
            },
            onPlayerInteract: event => {
                handleLiquidInputInteract(event.block, event.player);
            },
            onBreak: event => {
                unregisterLiquidInputBlock(event.block.dimension.id, event.block.location);
            }
        });
    } catch (e) { }

    try {
        data.blockComponentRegistry.registerCustomComponent("meltdown:reactor_alarm_block", {
            beforeOnPlayerPlace: event => {
                registerAlarmBlock(event.block.dimension.id, event.block.location);
            },
            onPlayerInteract: event => {
                handleAlarmInteract(event.block, event.player);
            },
            onBreak: event => {
                unregisterAlarmBlock(event.block.dimension.id, event.block.location);
            }
        });
    } catch (e) { }
});

world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
    if (event.block?.typeId === LIQUID_INPUT_ID) {
        const item = event.itemStack;
        if (item && (item.typeId === "minecraft:water_bucket" || item.typeId === "minecraft:powder_snow_bucket" || item.typeId === "minecraft:bucket")) {
            event.cancel = true;
            const player = event.player;
            const block = event.block;
            system.run(() => {
                handleLiquidInputInteract(block, player);
            });
        }
    }
});

world.afterEvents.playerBreakBlock.subscribe(event => {
    try {
        if (event.brokenBlockPermutation?.type?.id === LIQUID_INPUT_ID) {
            unregisterLiquidInputBlock(event.dimension.id, event.block.location);
        } else if (event.brokenBlockPermutation?.type?.id === REACTOR_ALARM_ID) {
            unregisterAlarmBlock(event.dimension.id, event.block.location);
        }
    } catch (e) { }
});

world.afterEvents.playerPlaceBlock.subscribe(event => {
    try {
        if (event.block.typeId === LIQUID_INPUT_ID) {
            registerLiquidInputBlock(event.block.dimension.id, event.block.location);
        } else if (event.block.typeId === REACTOR_ALARM_ID) {
            registerAlarmBlock(event.block.dimension.id, event.block.location);
        }
    } catch (e) { }
});

system.run(() => {
    try {
        system.sendScriptEvent("create_compat:register_recipe", JSON.stringify({
            machine: "crushing",
            recipe: {
                input: "meltdown:cryogen_ore",
                duration: 150,
                outputs: [
                    { item: "meltdown:cryogen", count: 2, chance: 1.0 },
                    { item: "meltdown:cryogen", count: 1, chance: 0.5 },
                    { item: "minecraft:cobblestone", count: 1, chance: 0.12 }
                ]
            }
        }));
    } catch (e) { }

    try {
        system.sendScriptEvent("create_compat:register_recipe", JSON.stringify({
            machine: "millstone",
            recipe: {
                input: "meltdown:cryogen_ore",
                duration: 200,
                outputs: [
                    { item: "meltdown:cryogen", count: 1, chance: 1.0 }
                ]
            }
        }));
    } catch (e) { }
});
