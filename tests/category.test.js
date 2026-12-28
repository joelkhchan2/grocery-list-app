import { test } from "node:test";
import assert from "node:assert/strict";
import { categoryOf, CATEGORY_ORDER, emojiOf } from "../src/category.js";

test("categoryOf maps common items to sensible categories", () => {
  assert.equal(categoryOf("Bananas"), "Produce");
  assert.equal(categoryOf("Boneless skinless chicken breast"), "Meat & Seafood");
  assert.equal(categoryOf("2% milk 4L"), "Dairy & Eggs");
  assert.equal(categoryOf("Black Diamond cheese"), "Dairy & Eggs");
  assert.equal(categoryOf("Sourdough bread"), "Bakery");
  assert.equal(categoryOf("Sekka rice"), "Pantry");
  assert.equal(categoryOf("Miss Vickie's chips"), "Snacks & Candy");
  assert.equal(categoryOf("Premier Protein shake"), "Beverages");
  assert.equal(categoryOf("Paper towel"), "Household");
});

test("categoryOf falls back to Other for unknown items", () => {
  assert.equal(categoryOf("Widget 3000"), "Other");
  assert.equal(categoryOf(""), "Other");
  assert.equal(categoryOf(null), "Other");
});

test("Other is a valid category in the order list", () => {
  assert.ok(CATEGORY_ORDER.includes("Other"));
});

test("emojiOf uses specific keyword, then category default, then null", () => {
  assert.equal(emojiOf("Cheese"), "🧀");
  assert.equal(emojiOf("Bananas"), "🍌");
  assert.equal(emojiOf("Boneless skinless chicken breast"), "🍗");
  assert.equal(emojiOf("Peanut butter"), "🥜");       // specific beats "butter"
  assert.equal(emojiOf("Sourdough bread"), "🍞");
  assert.equal(emojiOf("Sekka rice"), "🍚");
  assert.equal(emojiOf("Pineapple"), "🍍");             // specific beats "apple"
  assert.equal(emojiOf("Ruby grapefruit"), "🍊");       // beats "grape"
  assert.equal(emojiOf("Pepperoni sticks"), "🍕");      // beats "pepper"
  assert.equal(emojiOf("Some obscure thing"), null);   // unknown → no auto-emoji
  // category default when no specific keyword: a Pantry item with no keyword hit
  assert.equal(emojiOf("Cornstarch"), "🌽");           // "corn" keyword → produce corn
});

test("categoryOf matches whole words and lets the actual thing win", () => {
  const cases = {
    "Ice cream": "Frozen", "Frozen chicken": "Frozen", "Eggplant": "Produce", "Eggs": "Dairy & Eggs",
    "Peanut butter": "Pantry", "Shaving cream": "Personal Care", "Toilet paper rolls": "Household",
    "Hamburger buns": "Bakery", "Chicken broth": "Pantry", "Orange juice": "Beverages",
    "Potato chips": "Snacks & Candy", "Tuna in water": "Meat & Seafood", "Strawberries": "Produce",
    "Tomatoes": "Produce", "Pineapple": "Produce", "Pepperoni": "Meat & Seafood",
  };
  for (const [name, cat] of Object.entries(cases)) assert.equal(categoryOf(name), cat, name);
});

test("categoryOf handles preparation words, qualifiers and set phrases", () => {
  const cases = {
    "Dried basil": "Pantry", "Fresh basil": "Produce", "Canned tomatoes": "Pantry",
    "Garlic powder": "Pantry", "Aluminum tray for ham": "Household", "Beef broth, salt reduced": "Pantry",
    "Medium freezer bags": "Household", "Pizza pops": "Frozen", "Baking soda": "Pantry",
    "Jalapeño hummus": "Deli & Prepared", "3 in 1 milk tea": "Beverages", "Coconut milk": "Pantry",
    "Egg rolls": "Frozen", "Plug in freshener": "Household", "Pad thai": "Other", "Cotton pads": "Personal Care",
  };
  for (const [name, cat] of Object.entries(cases)) assert.equal(categoryOf(name), cat, name);
});
