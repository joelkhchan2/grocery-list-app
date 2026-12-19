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

test("longest keyword wins: specific terms beat generic substrings", () => {
  assert.equal(categoryOf("Cranberry ginger ale"), "Beverages");
  assert.equal(categoryOf("Orange juice"), "Beverages");
  assert.equal(categoryOf("Peanut butter"), "Pantry");
  assert.equal(categoryOf("Popcorn"), "Snacks & Candy");
  assert.equal(categoryOf("Ice cream"), "Frozen");
  assert.equal(categoryOf("Eggplant"), "Produce");
  assert.equal(categoryOf("Coffee creamer"), "Dairy & Eggs");
  assert.equal(categoryOf("Aluminum foil"), "Household");
  assert.equal(categoryOf("Pork sausage"), "Meat & Seafood");
  assert.equal(categoryOf("Dill pickles"), "Pantry");
});

test("fresh herbs are Produce", () => {
  for (const h of ["Thyme", "Fresh basil", "Rosemary", "Green onions", "Mint"]) assert.equal(categoryOf(h), "Produce", h);
});

test("compound items resolve to their real aisle", () => {
  assert.equal(categoryOf("Hamburger buns"), "Bakery");
  assert.equal(categoryOf("Chicken stock"), "Pantry");
  assert.equal(categoryOf("Coconut milk"), "Pantry");
  assert.equal(categoryOf("Peppermint candy"), "Snacks & Candy");
});
