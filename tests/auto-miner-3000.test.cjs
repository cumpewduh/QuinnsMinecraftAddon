const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const behaviorPack = "behavior_packs/auto_miner_3000_bp";
const resourcePack = "resource_packs/auto_miner_3000_rp";
const minerId = "auto_miner_3000:auto_miner";
const recipe = JSON.parse(fs.readFileSync(`${behaviorPack}/recipes/auto_miner.json`))["minecraft:recipe_shaped"];
const entity = JSON.parse(fs.readFileSync(`${behaviorPack}/entities/auto_miner.json`))["minecraft:entity"];
const item = JSON.parse(fs.readFileSync(`${behaviorPack}/items/auto_miner.json`))["minecraft:item"];
const behaviorManifest = JSON.parse(fs.readFileSync(`${behaviorPack}/manifest.json`));
const resourceManifest = JSON.parse(fs.readFileSync(`${resourcePack}/manifest.json`));
const clientEntity = JSON.parse(fs.readFileSync(`${resourcePack}/entity/auto_miner.entity.json`))["minecraft:client_entity"];
const geometry = JSON.parse(fs.readFileSync(`${resourcePack}/models/entity/auto_miner.geo.json`))["minecraft:geometry"][0];
const itemAtlas = JSON.parse(fs.readFileSync(`${resourcePack}/textures/item_texture.json`));
const clientDescription = clientEntity.description;

assert.deepEqual(recipe.pattern, [" R ", "IPI", "OOO"]);
assert.equal(recipe.key.R.item, "minecraft:redstone");
assert.equal(recipe.key.P.item, "minecraft:iron_pickaxe");
assert.equal(recipe.key.I.item, "minecraft:iron_block");
assert.equal(recipe.key.O.item, "minecraft:obsidian");
assert.equal(recipe.result.item, minerId);
assert.equal(entity.description.identifier, minerId);
assert.equal(entity.components["minecraft:inventory"].inventory_size, 30);
assert.equal(item.components["minecraft:entity_placer"].entity, minerId);
assert.ok(fs.existsSync(`${behaviorPack}/${entity.components["minecraft:loot"].table}`));
assert.equal(clientDescription.identifier, minerId);
assert.equal(clientDescription.geometry.default, geometry.description.identifier);
assert.ok(fs.existsSync(`${resourcePack}/${clientDescription.textures.default}.png`));
const faceNames = ["north", "east", "south", "west", "up", "down"];
for (const cube of geometry.bones.flatMap(bone => bone.cubes)) {
  for (const face of faceNames) {
    const uv = cube.uv[face];
    assert.ok(uv, `${face} face has an explicit texture mapping`);
    assert.ok(uv.uv[0] + uv.uv_size[0] <= geometry.description.texture_width);
    assert.ok(uv.uv[1] + uv.uv_size[1] <= geometry.description.texture_height);
  }
}
assert.equal(
  behaviorManifest.dependencies.find(dependency => dependency.uuid)?.uuid,
  resourceManifest.header.uuid,
);
assert.ok(behaviorManifest.dependencies.some(dependency => dependency.module_name === "@minecraft/server-ui"));
assert.ok(fs.existsSync(`${resourcePack}/${itemAtlas.texture_data.auto_miner_3000.textures}.png`));

class ItemStack {
  constructor(typeId, amount = 1) {
    this.typeId = typeId;
    this.amount = amount;
    this.maxAmount = 64;
  }
  clone() { return new ItemStack(this.typeId, this.amount); }
}

class Container {
  constructor(size = 30) {
    this.size = size;
    this.slots = Array(size);
  }
  getItem(slot) { return this.slots[slot]; }
  setItem(slot, item) { this.slots[slot] = item; }
  addItem(item) {
    let remaining = item.amount;
    for (let slot = 0; slot < this.size && remaining > 0; slot++) {
      const current = this.slots[slot];
      if (current?.typeId === item.typeId && current.amount < current.maxAmount) {
        const moved = Math.min(remaining, current.maxAmount - current.amount);
        current.amount += moved;
        remaining -= moved;
      }
    }
    for (let slot = 0; slot < this.size && remaining > 0; slot++) {
      if (!this.slots[slot]) {
        const moved = Math.min(remaining, item.maxAmount);
        this.slots[slot] = new ItemStack(item.typeId, moved);
        remaining -= moved;
      }
    }
    return remaining ? new ItemStack(item.typeId, remaining) : undefined;
  }
}

function setup(initialBlocks = {}) {
  const blocks = new Map(Object.entries(initialBlocks));
  const minerInventory = new Container(30);
  const playerInventory = new Container(36);
  const ui = { buttons: [], selection: undefined };
  const miner = {
    id: "miner-1",
    typeId: minerId,
    isValid: true,
    location: { x: 0.5, y: 1, z: 0.5 },
    dimension: undefined,
    getViewDirection: () => ({ x: 0, y: 0, z: 1 }),
    getRotation: () => ({ x: 0, y: 0 }),
    getComponent: id => id === "minecraft:inventory" ? { container: minerInventory } : undefined,
    teleport(location) { this.location = location; },
  };
  const dimension = {
    getEntities: () => [miner],
    getBlock(location) {
      const key = `${location.x},${location.y},${location.z}`;
      return {
        get typeId() { return blocks.get(key) ?? "minecraft:air"; },
        get isAir() { return !blocks.has(key) || blocks.get(key) === "minecraft:air"; },
        getComponent: () => undefined,
        setType(typeId) { blocks.set(key, typeId); },
      };
    },
  };
  miner.dimension = dimension;
  const player = {
    isValid: true,
    messages: [],
    getComponent: id => id === "minecraft:inventory" ? { container: playerInventory } : undefined,
    sendMessage(message) { this.messages.push(message); },
  };
  const callbacks = [];
  let interval;
  const context = vm.createContext({
    ActionFormData: class {
      constructor() { this.buttons = []; }
      title() { return this; }
      body() { return this; }
      button(label) { this.buttons.push(label); return this; }
      async show() {
        ui.buttons = this.buttons;
        return { canceled: ui.selection === undefined, selection: ui.selection };
      }
    },
    ItemStack,
    console: { warn() {} },
    system: { runInterval(callback) { interval = callback; } },
    world: {
      afterEvents: {
        playerInteractWithEntity: {
          subscribe(callback) { callbacks.push(callback); },
        },
      },
      getDimension: id => id === "overworld" ? dimension : { getEntities: () => [] },
    },
  });
  const script = fs.readFileSync(`${behaviorPack}/scripts/main.js`, "utf8").replace(/^import .*;\r?\n/gm, "");
  vm.runInContext(script, context);

  return {
    blocks, dimension, miner, minerInventory, player, playerInventory, ui,
    interact: () => callbacks.forEach(callback => callback({ player, target: miner })),
    tick: () => interval(),
  };
}

function verifyMiningAndMovement() {
  const state = setup({
    "0,1,1": "minecraft:coal_ore",
    "-1,1,1": "minecraft:dirt",
    "1,1,1": "minecraft:stone",
  });
  state.tick();
  assert.equal(state.miner.location.z, 1.5, "miner advances one block after clearing its tunnel section");
  assert.equal(state.blocks.get("0,1,1"), "minecraft:air");
  assert.equal(state.blocks.get("-1,1,1"), "minecraft:air");
  assert.equal(state.blocks.get("1,1,1"), "minecraft:air");
  assert.equal(state.minerInventory.getItem(0).typeId, "minecraft:coal");
  assert.equal(state.minerInventory.getItem(0).amount, 1);
}

async function verifyInventoryTransfer() {
  const state = setup({ "0,1,1": "minecraft:coal_ore" });
  state.tick();
  state.ui.selection = 0;
  state.interact();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.ui.buttons.length, 30, "tap UI shows all 30 inventory slots");
  assert.equal(state.playerInventory.getItem(0).typeId, "minecraft:coal");
  assert.equal(state.minerInventory.getItem(0), undefined);
}

async function main() {
  verifyMiningAndMovement();
  await verifyInventoryTransfer();

  const state = setup({ "0,1,1": "minecraft:coal_ore" });
  for (let slot = 0; slot < 30; slot++) {
    state.minerInventory.setItem(slot, new ItemStack("minecraft:cobblestone", 64));
  }
  state.tick();
  assert.equal(state.blocks.get("0,1,1"), "minecraft:coal_ore", "full inventory preserves the next ore block");
  assert.equal(state.miner.location.z, 0.5, "full inventory pauses forward progress");

  console.log("PASS: Auto Miner recipe, 30-slot inventory, ore-only mining, tunnel progress, and inventory transfer");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
