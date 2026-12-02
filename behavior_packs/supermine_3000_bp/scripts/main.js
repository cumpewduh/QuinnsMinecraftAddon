import { system, world } from "@minecraft/server";

const BIG_IRON_PICKAXE_ID = "supermine_3000:big_iron_pickaxe";
const IRON_PICKAXE_TAGS = ["stone", "metal", "iron_pick_diggable"];

function getPlaneAxes(viewDirection) {
  const absolute = {
    x: Math.abs(viewDirection.x),
    y: Math.abs(viewDirection.y),
    z: Math.abs(viewDirection.z),
  };

  if (absolute.y >= absolute.x && absolute.y >= absolute.z) {
    return ["x", "z"];
  }
  if (absolute.x >= absolute.z) {
    return ["y", "z"];
  }
  return ["x", "y"];
}

function isIronPickaxeMineable(block) {
  return IRON_PICKAXE_TAGS.some(tag => block.hasTag(tag));
}

function commandPosition(location) {
  return `${location.x} ${location.y} ${location.z}`;
}

function mineArea(player, center, planeAxes, selectedSlot) {
  const inventory = player.getComponent("minecraft:inventory")?.container;
  const tool = inventory?.getItem(selectedSlot);
  if (tool?.typeId !== BIG_IRON_PICKAXE_ID) {
    return;
  }

  let mined = 0;
  for (let first = -4; first <= 4; first++) {
    for (let second = -4; second <= 4; second++) {
      if (first === 0 && second === 0) {
        continue;
      }

      const location = { ...center };
      location[planeAxes[0]] += first;
      location[planeAxes[1]] += second;

      const block = player.dimension.getBlock(location);
      if (
        !block ||
        block.isAir ||
        !isIronPickaxeMineable(block) ||
        block.getComponent("minecraft:inventory")
      ) {
        continue;
      }

      const target = commandPosition(location);
      const spawn = commandPosition({
        x: location.x + 0.5,
        y: location.y + 0.5,
        z: location.z + 0.5,
      });
      player.runCommand(`loot spawn ${spawn} mine ${target} mainhand`);
      block.setType("minecraft:air");
      mined++;
    }
  }

  if (mined > 0) {
    player.sendMessage(`Big Iron Pickaxe mined ${mined} extra block${mined === 1 ? "" : "s"}.`);
  }
}

world.afterEvents.playerBreakBlock.subscribe(event => {
  if (event.itemStackBeforeBreak?.typeId !== BIG_IRON_PICKAXE_ID) {
    return;
  }

  const center = {
    x: event.block.location.x,
    y: event.block.location.y,
    z: event.block.location.z,
  };
  const planeAxes = getPlaneAxes(event.player.getViewDirection());
  const selectedSlot = event.player.selectedSlotIndex;

  system.run(() => {
    try {
      mineArea(event.player, center, planeAxes, selectedSlot);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[Supermine 3000] Big Iron Pickaxe area mining stopped: ${message}`);
      event.player.sendMessage("Big Iron Pickaxe area mining stopped before all blocks were cleared. Check the content log.");
    }
  });
});
