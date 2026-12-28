// Built-in grocery category dictionary for "sort/group by category".
// Heuristic keyword match on whole words in the item name. No external database;
// expand the keyword lists as needed. Anything unmatched falls into "Other".

export const CATEGORY_ORDER = [
  "Produce",
  "Meat & Seafood",
  "Deli & Prepared",
  "Dairy & Eggs",
  "Bakery",
  "Frozen",
  "Pantry",
  "Snacks & Candy",
  "Beverages",
  "Household",
  "Personal Care",
  "Baby & Pet",
  "Other",
];

// Keyword → category. Whole words, lowercase; plurals are matched automatically, but
// compound words ("pineapple") need their own entry. See categoryOf for precedence.
const KEYWORDS = {
  "Produce": [
    "apple", "banana", "orange", "clementine", "mandarin", "tangerine", "grape", "berry",
    "strawberry", "blueberry", "raspberry", "blackberry", "cranberry", "watermelon", "cantaloupe",
    "honeydew", "melon", "grapefruit", "pineapple", "mango", "papaya", "kiwi", "peach", "nectarine",
    "plum", "apricot", "pear", "cherry", "pomegranate", "fig", "lemon", "lime", "avocado", "fruit",
    "lettuce", "romaine", "arugula", "spinach", "kale", "chard", "cabbage", "bok choy", "gai lan",
    "choy sum", "tong ho", "chrysanthemum leaf", "chrysanthemum leaves", "bean sprout",
    "brussels sprout", "sprout", "broccoli", "broccolini", "cauliflower", "tomato", "potato",
    "sweet potato", "yam", "onion", "shallot", "scallion", "leek", "garlic", "ginger", "carrot",
    "parsnip", "beet", "radish", "daikon", "turnip", "celery", "cucumber", "zucchini", "squash",
    "pumpkin", "eggplant", "pepper", "jalapeno", "mushroom", "enoki", "corn", "asparagus",
    "green bean", "snow pea", "snap pea", "okra", "herb", "basil", "cilantro", "coriander leaf",
    "parsley", "mint", "dill", "chive", "rosemary", "thyme", "sage", "lemongrass", "salad", "slaw",
    "coleslaw", "veggie", "vegetable", "greens",
  ],
  "Meat & Seafood": [
    "chicken", "beef", "pork", "turkey", "duck", "lamb", "veal", "ham", "bacon", "sausage",
    "salami", "prosciutto", "pepperoni", "kielbasa", "kolbassa", "chorizo", "hot dog", "meatball",
    "hamburger", "cheeseburger", "burger patty", "burger patties", "steak", "ribeye", "sirloin",
    "brisket", "roast", "rib", "short rib", "wing", "thigh", "drumstick", "breast", "chicken strip",
    "turkey link", "ground meat", "ground beef", "ground pork", "ground chicken", "ground turkey",
    "deli meat", "fish", "salmon", "tuna", "cod", "tilapia", "halibut", "trout", "basa", "sardine",
    "shrimp", "prawn", "scallop", "crab", "lobster", "mussel", "clam", "oyster", "squid",
    "calamari", "seafood",
  ],
  "Deli & Prepared": [
    "hummus", "dip", "guacamole", "tzatziki", "salsa fresca", "charcuterie", "rotisserie chicken",
    "meal kit", "fishcake", "fish cake", "fish ball", "tofu", "tempeh", "kimchi", "sushi",
    "sandwich", "deli", "potato salad", "pasta salad", "egg salad", "quiche",
  ],
  "Dairy & Eggs": [
    "milk", "evaporated milk", "condensed milk", "buttermilk", "cream", "sour cream",
    "whipping cream", "creamer", "half and half", "butter", "becel", "margarine", "egg", "yogurt",
    "yoghurt", "yogourt", "activia", "kefir", "cheese", "cheddar", "mozzarella", "parmesan",
    "parmasean", "feta", "gouda", "brie", "camembert", "havarti", "swiss cheese", "colby",
    "colby jack", "monterey jack", "ricotta", "mascarpone", "paneer", "halloumi", "boursin",
    "babybel", "laughing cow", "cottage cheese",
  ],
  "Bakery": [
    "bread", "loaf", "loaves", "sourdough", "baguette", "bagel", "bun", "roll", "croissant",
    "muffin", "english muffin", "scone", "biscuit", "pita", "naan", "roti", "paratha", "tortilla",
    "wrap", "flatbread", "pizza crust", "dough", "pastry", "donut", "doughnut", "danish", "cake",
    "cupcake", "cheesecake", "pie", "tart", "brownie", "pancake",
  ],
  "Frozen": [
    "egg roll", "pot pie", "chicken pot pie",
    "ice cream", "gelato", "sorbet", "popsicle", "freezie", "ice pop", "pizza", "pizza pop",
    "pizza pocket", "pizza roll", "popper", "fries", "french fries", "hash brown", "tater tot",
    "perogy", "perogies", "pierogi", "dumpling", "potsticker", "gyoza", "spring roll", "waffle",
    "fish stick", "chicken nugget", "nugget", "ice",
  ],
  "Pantry": [
    "coconut milk", "cake mix", "pancake mix", "applesauce", "apple sauce",
    "rice", "pasta", "spaghetti", "penne", "macaroni", "cavatappi", "fusilli", "lasagna", "gnocchi",
    "noodle", "ramen", "vermicelli", "udon", "soba", "quinoa", "couscous", "barley", "flour",
    "sugar", "brown sugar", "salt", "pepper corn", "peppercorn", "black pepper", "white pepper",
    "baking soda", "baking powder", "yeast", "cornstarch", "vanilla extract", "chocolate chip",
    "cocoa", "sprinkle", "breadcrumb", "bread crumb", "panko", "stuffing", "oil", "vinegar",
    "sauce", "pasta sauce", "soy sauce", "fish sauce", "hot sauce", "sriracha", "dressing", "mayo",
    "mayonnaise", "aioli", "ketchup", "mustard", "relish", "pickle", "olive", "caper", "salsa",
    "gravy", "paste", "miso", "gochujang", "gochujang paste", "wasabi", "mirin", "dashi",
    "furikake", "furikaka", "curry", "chipotle", "spice", "seasoning", "powder", "cayenne", "cumin",
    "paprika", "nutmeg", "cinnamon", "oregano", "turmeric", "bay leaf", "bay leaves", "chili flake",
    "pepper flake", "seed", "soup", "broth", "stock", "bouillon", "bean", "lentil", "chickpea",
    "canned", "cereal", "granola", "oat", "oats", "oatmeal", "peanut butter", "almond butter",
    "nutella", "spread", "jam", "jelly", "honey", "syrup", "coffee", "espresso", "tea",
    "hot chocolate", "lemon juice", "lime juice", "nissin", "sekka", "instant", "dried",
  ],
  "Snacks & Candy": [
    "rice cake",
    "chip", "crisp", "good crisp", "vickie", "dorito", "cheeto", "tostito", "ruffle",
    "lays classic", "pringle", "sun chip", "harvest snap", "cracker", "goldfish", "pretzel",
    "popcorn", "nacho", "onion ring", "cookie", "oreo", "candy", "gummy", "gummies", "chocolate",
    "kit kat", "turtle", "gum", "mint candy", "yakgwa", "gingerbread house", "snack", "munchies",
    "trail mix", "granola bar", "protein bar", "pure protein", "energy ball", "fruit snack",
    "jerky", "nut", "nut bar", "peanut", "almond", "cashew", "walnut", "pecan", "pistachio",
    "dried fruit", "raisin", "pudding", "jello",
  ],
  "Beverages": [
    "water", "sparkling water", "juice", "soda", "pop", "cola", "coke", "pepsi", "sprite",
    "ginger ale", "gingerale", "canada dry", "chilsung", "tonic", "seltzer", "lemonade", "iced tea",
    "milk tea", "bubble tea", "drink", "energy drink", "gatorade", "kombucha", "smoothie",
    "protein shake", "premier protein", "oat beverage", "almond beverage", "beer", "wine", "cider",
    "vodka", "rum", "gin", "whisky", "whiskey", "sake", "soju", "liquor",
  ],
  "Household": [
    "paper towel", "toilet paper", "toilet paper roll", "paper towel roll", "tissue", "napkin",
    "kleenex", "detergent", "dish soap", "hand soap", "soap", "dishwasher", "dishwasher pod",
    "cleaner", "bleach", "disinfectant", "lysol", "lysol spray", "lysol wipe", "wipe", "sponge",
    "scrubber", "swiffer", "duster", "mop", "broom", "laundry", "laundry vibration pad",
    "fabric softener", "dryer sheet", "stain remover", "garbage bag", "trash bag", "freezer bag",
    "ziploc", "sandwich bag", "bag", "foil", "aluminum foil", "tray", "aluminum tray",
    "parchment paper", "plastic wrap", "container", "skewer", "toothpick", "battery", "batteries",
    "light bulb", "candle", "match", "lighter", "freshener", "febreze", "glade", "plug in",
    "plug-in", "shower curtain", "shower curtain clip", "curtain", "bath mat", "toilet seat",
    "bug trapper", "bug spray", "trap",
  ],
  "Personal Care": [
    "shampoo", "conditioner", "body wash", "face wash", "cleanser", "cetaphil", "toner",
    "moisturizer", "lotion", "vaseline", "sunscreen", "aveeno", "eye cream", "face cream",
    "hand cream", "shaving cream", "razor", "deodorant", "toothpaste", "toothbrush", "floss",
    "mouthwash", "listerine", "scope", "sensodyne", "oral b", "chapstick", "lip balm", "eos",
    "makeup", "cotton pad", "cotton swab", "q-tip", "tampon", "maxi pad", "panty liner",
    "feminine", "vitamin", "multivitamin", "medicine", "prescription", "advil", "tylenol", "tums",
    "bandage", "band-aid",
  ],
  "Baby & Pet": [
    "diaper", "baby wipe", "baby formula", "formula", "baby food", "dog food", "cat food",
    "dog treat", "cat treat", "pet", "litter", "kibble",
  ],
};

const MATCHERS = Object.entries(KEYWORDS).flatMap(([cat, kws]) => kws.map((k) => {
  const plural = k.endsWith("y") ? `|${k.slice(0, -1)}ies` : "";
  return { cat, re: new RegExp(`\\b(?:${k}(?:s|es)?${plural})\\b`, "g") };
}));

// Return the category name for an item name (or "Other" if nothing matches). In order:
//  1. "frozen" anywhere → Frozen; else "dried" / "canned" anywhere → Pantry.
//  2. Ignore what follows a comma, "in", "with" or "for", and anything in (brackets).
//  3. The match ending LAST wins, because English puts the actual thing last ("chicken broth"
//     is broth); among equal endings the longest wins ("peanut butter" beats "butter").
export function categoryOf(name) {
  const full = String(name || "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  if (/\bfrozen\b/.test(full)) return "Frozen";
  if (/\b(?:dried|canned)\b/.test(full)) return "Pantry";
  const head = full.replace(/\([^)]*\)/g, " ").split(/,|\s(?:with|for)\s|(?<!\d|plug)\sin\s/)[0];   // not "3 in 1", "plug in"
  let best = null;
  for (const { cat, re } of MATCHERS) {
    for (const m of head.matchAll(re)) {
      const end = m.index + m[0].length;
      if (!best || end > best.end || (end === best.end && m[0].length > best.len)) {
        best = { cat, end, len: m[0].length };
      }
    }
  }
  return best ? best.cat : "Other";
}

// Keyword → emoji, ordered most-specific first (first substring match wins). Only ~130
// food emojis exist, so this is a curated map, not a dataset. Falls back to a per-category
// default, then to null (no auto-emoji) for genuinely unknown items.
const EMOJI_KEYWORDS = [
  ["ice cream", "🍦"], ["peanut butter", "🥜"], ["coconut", "🥥"], ["hot dog", "🌭"],
  ["olive oil", "🫒"], ["ground beef", "🥩"], ["green bean", "🫘"],
  ["toilet paper", "🧻"], ["paper towel", "🧻"], ["toothpaste", "🪥"], ["toothbrush", "🪥"],
  ["dish soap", "🧼"], ["body wash", "🧼"], ["baby food", "🍼"], ["dog food", "🐶"], ["cat food", "🐱"],
  // produce
  ["banana", "🍌"], ["apple", "🍎"], ["orange", "🍊"], ["lemon", "🍋"], ["lime", "🍋"],
  ["grape", "🍇"], ["strawberr", "🍓"], ["blueberr", "🫐"], ["raspberr", "🍓"], ["berry", "🍓"],
  ["watermelon", "🍉"], ["melon", "🍈"], ["mango", "🥭"], ["peach", "🍑"], ["pear", "🍐"],
  ["cherry", "🍒"], ["pineapple", "🍍"], ["grapefruit", "🍊"], ["avocado", "🥑"], ["eggplant", "🍆"], ["tomato", "🍅"],
  ["pepperoni", "🍕"],
  ["potato", "🥔"], ["onion", "🧅"], ["garlic", "🧄"], ["carrot", "🥕"], ["corn", "🌽"],
  ["broccoli", "🥦"], ["cucumber", "🥒"], ["mushroom", "🍄"], ["lettuce", "🥬"], ["spinach", "🥬"],
  ["kale", "🥬"], ["cabbage", "🥬"], ["pepper", "🫑"], ["chili", "🌶️"], ["ginger", "🫚"],
  // meat & seafood
  ["chicken", "🍗"], ["turkey", "🦃"], ["bacon", "🥓"], ["steak", "🥩"], ["beef", "🥩"],
  ["pork", "🥩"], ["lamb", "🥩"], [" ham ", "🥩"], ["sausage", "🌭"], ["shrimp", "🦐"],
  ["salmon", "🐟"], ["tuna", "🐟"], ["tilapia", "🐟"], ["fish", "🐟"], ["cod", "🐟"], ["seafood", "🦐"],
  // dairy & eggs
  ["milk", "🥛"], ["cheese", "🧀"], ["egg", "🥚"], ["butter", "🧈"], ["yogurt", "🥛"],
  ["yoghurt", "🥛"], ["cream", "🍦"],
  // bakery
  ["bread", "🍞"], ["bagel", "🥯"], ["croissant", "🥐"], ["baguette", "🥖"], ["pretzel", "🥨"],
  ["muffin", "🧁"], ["cupcake", "🧁"], ["cake", "🎂"], ["waffle", "🧇"], ["pancake", "🥞"],
  ["donut", "🍩"], ["doughnut", "🍩"], ["tortilla", "🫓"], ["pita", "🫓"], ["naan", "🫓"], ["wrap", "🌯"],
  // pantry
  ["pizza", "🍕"], ["fries", "🍟"], ["rice", "🍚"], ["pasta", "🍝"], ["spaghetti", "🍝"],
  ["noodle", "🍜"], ["ramen", "🍜"], ["honey", "🍯"], ["syrup", "🍯"], ["jam", "🍯"],
  ["salt", "🧂"], ["nut", "🥜"], ["bean", "🫘"], ["lentil", "🫘"], ["chickpea", "🫘"],
  ["soup", "🥫"], ["broth", "🥫"], ["stock", "🥫"], ["canned", "🥫"], ["sauce", "🥫"],
  ["ketchup", "🥫"], ["mustard", "🥫"], ["cereal", "🥣"], ["oats", "🥣"], ["oatmeal", "🥣"],
  // snacks & candy
  ["popcorn", "🍿"], ["chip", "🍟"], ["crisp", "🍟"], ["cookie", "🍪"], ["chocolate", "🍫"],
  ["candy", "🍬"], ["cracker", "🍘"],
  // beverages
  ["water", "💧"], ["juice", "🧃"], ["soda", "🥤"], ["cola", "🥤"], [" pop ", "🥤"],
  ["beer", "🍺"], ["wine", "🍷"], ["coffee", "☕"], ["tea", "🍵"], ["gatorade", "🥤"], ["smoothie", "🥤"],
  // household
  ["tissue", "🧻"], ["napkin", "🧻"], ["soap", "🧼"], ["detergent", "🧴"], ["laundry", "🧺"],
  ["bleach", "🧽"], ["sponge", "🧽"], ["cleaner", "🧽"], ["garbage bag", "🗑️"], ["trash bag", "🗑️"],
  // personal care
  ["shampoo", "🧴"], ["conditioner", "🧴"], ["deodorant", "🧴"], ["razor", "🪒"], ["lotion", "🧴"],
  ["sunscreen", "🧴"], ["floss", "🪥"], ["mouthwash", "🪥"], ["sensodyne", "🪥"],
  ["vitamin", "💊"], ["medicine", "💊"], ["advil", "💊"], ["tylenol", "💊"], ["bandage", "🩹"],
  // baby & pet
  ["diaper", "🍼"], ["formula", "🍼"], ["litter", "🐱"], ["kibble", "🐾"],
];

const CATEGORY_EMOJI = {
  "Produce": "🥦", "Meat & Seafood": "🥩", "Deli & Prepared": "🥗", "Dairy & Eggs": "🧀", "Bakery": "🍞",
  "Frozen": "🧊", "Pantry": "🥫", "Snacks & Candy": "🍫", "Beverages": "🥤",
  "Household": "🧽", "Personal Care": "🧴", "Baby & Pet": "🍼",
};

// Longest keyword first, so a specific term beats a generic substring it contains
// (pineapple before apple, grapefruit before grape, pepperoni before pepper).
const EMOJI_BY_LEN = [...EMOJI_KEYWORDS].sort((a, b) => b[0].length - a[0].length);

// Best-guess emoji for an item name: a specific keyword match, else the category default,
// else null (unknown → no auto-emoji rather than a wrong one).
export function emojiOf(name) {
  const n = ` ${String(name || "").toLowerCase()} `;
  for (const [kw, em] of EMOJI_BY_LEN) if (n.includes(kw)) return em;
  return CATEGORY_EMOJI[categoryOf(name)] || null;
}
