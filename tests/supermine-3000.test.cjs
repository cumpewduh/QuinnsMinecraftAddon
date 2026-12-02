const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const behaviorPack = "behavior_packs/supermine_3000_bp";
const resourcePack = "resource_packs/supermine_3000_rp";
const item = JSON.parse(fs.readFileSync(`${behaviorPack}/items/super_pickaxe.json`))["minecraft:item"];
const components = item.components;
const recipe = JSON.parse(fs.readFileSync(`${behaviorPack}/recipes/super_pickaxe.json`))["minecraft:recipe_shaped"];
const kit = fs.readFileSync(`${behaviorPack}/functions/supermine_3000_kit.mcfunction`, "utf8");
const behaviorManifest = JSON.parse(fs.readFileSync(`${behaviorPack}/manifest.json`));
const resourceManifest = JSON.parse(fs.readFileSync(`${resourcePack}/manifest.json`));
const atlas = JSON.parse(fs.readFileSync(`${resourcePack}/textures/item_texture.json`));

assert.equal(item.description.identifier, "supermine_3000:super_pickaxe");
assert.ok(components["minecraft:tags"].tags.includes("minecraft:is_pickaxe"));
assert.equal(components["minecraft:durability"].max_durability, 4096);
assert.ok(
  components["minecraft:digger"].destroy_speeds.some(speed => speed.speed >= 30),
  "Supermine should dig faster than vanilla pickaxes",
);
assert.equal(recipe.result.item, item.description.identifier);
assert.equal(recipe.key.P.item, "minecraft:netherite_pickaxe");
assert.ok(kit.includes(`give @s ${item.description.identifier} 1`));
const resourceDependency = behaviorManifest.dependencies.find(dependency => dependency.uuid);
assert.equal(resourceDependency.uuid, resourceManifest.header.uuid);
assert.deepEqual(resourceDependency.version, resourceManifest.header.version);
const textureKey = components["minecraft:icon"].textures.default;
const texturePath = atlas.texture_data[textureKey].textures;
assert.ok(fs.existsSync(path.join(resourcePack, `${texturePath}.png`)), "item icon texture exists");

console.log("PASS: Supermine 3000 item, mining speed, recipe, manifests, and icon");
