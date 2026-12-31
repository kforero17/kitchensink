import type { Trait } from '@/domain/dietary';

type LabelledRecipe = {
  title: string;
  minutes: number;
  servings: number;
  /** Calories, protein, carbs and fat for one serving. */
  macros: readonly [number, number, number, number];
  /** Labelled by hand from the ingredients, so that the allergy rules are not tested against themselves. */
  contains: readonly Trait[];
  lines: readonly string[];
};

const recipe = (
  title: string, minutes: number, servings: number, macros: LabelledRecipe['macros'], contains: string, lines: string,
): LabelledRecipe => (
  { title, minutes, servings, macros, contains: contains.split(' ').filter(Boolean) as Trait[], lines: lines.split('; ') }
);

export const RECIPES: readonly LabelledRecipe[] = [
  recipe('Overnight oats with berries', 10, 2, [380, 18, 58, 9], 'milk gluten', '1 cup rolled oats; 1 cup milk; 1/2 cup Greek yogurt; 1 cup blueberries'),
  recipe('Banana oatmeal', 10, 2, [310, 9, 60, 5], 'gluten', '1 cup rolled oats; 2 cups water; 2 bananas; 1 tsp cinnamon'),
  recipe('Spinach omelette', 15, 1, [320, 24, 4, 23], 'egg milk', '3 eggs; 2 cups spinach; 1 oz cheddar cheese; 1 tsp olive oil'),
  recipe('Buttermilk pancakes', 25, 4, [420, 12, 60, 14], 'egg milk wheat gluten', '2 cups flour; 2 cups buttermilk; 2 eggs; 3 tbsp butter'),
  recipe('Breakfast tofu scramble', 20, 2, [290, 22, 12, 18], 'soy', '14 oz firm tofu; 1 onion; 2 cups spinach; 1 tbsp olive oil; 1 tsp turmeric'),
  recipe('Breakfast potatoes with black beans', 35, 4, [340, 12, 58, 7], '', '1 1/2 lb potatoes; 1 can black beans; 1 onion; 2 tbsp olive oil'),
  recipe('Sausage and egg breakfast burritos', 30, 4, [520, 28, 38, 28], 'egg milk wheat gluten meat', '8 oz pork sausage; 6 eggs; 4 flour tortillas; 1/2 cup cheddar cheese'),
  recipe('Smoked salmon breakfast toast', 10, 1, [350, 25, 32, 13], 'fish wheat gluten milk', '3 oz smoked salmon; 2 slices bread; 1 tbsp cream cheese'),
  recipe('Lemon chicken with rice', 40, 4, [520, 42, 52, 14], 'meat', '1 1/2 lb chicken breast; 1 1/2 cups rice; 1 lemon; 2 tbsp olive oil; 3 cloves garlic'),
  recipe('Chicken noodle soup', 45, 6, [330, 28, 34, 8], 'egg wheat gluten meat', '1 lb chicken thighs; 8 oz egg noodles; 3 carrots; 2 stalks celery; 1 onion'),
  recipe('Beef chili', 60, 6, [450, 34, 36, 18], 'meat', '1 1/2 lb ground beef; 2 cans kidney beans; 1 can diced tomatoes; 1 onion; 2 tbsp chili powder'),
  recipe('Beef and broccoli', 25, 4, [430, 35, 22, 22], 'soy wheat gluten meat', '1 lb flank steak; 4 cups broccoli; 1/4 cup soy sauce; 1 tbsp cornstarch; 2 cloves garlic'),
  recipe('Spaghetti bolognese', 50, 6, [560, 32, 66, 18], 'wheat gluten meat', '1 lb ground beef; 1 lb spaghetti; 1 can crushed tomatoes; 1 onion; 2 carrots'),
  recipe('Baked salmon and potatoes', 35, 2, [540, 38, 40, 24], 'fish', '12 oz salmon fillet; 1 lb potatoes; 1 lemon; 1 tbsp olive oil'),
  recipe('Fish tacos', 25, 4, [390, 30, 40, 12], 'fish', '1 lb cod; 8 corn tortillas; 2 cups cabbage; 1 lime; 1 avocado'),
  recipe('Tuna and white bean salad', 10, 2, [410, 36, 34, 14], 'fish', '2 cans tuna; 1 can white beans; 1 red onion; 2 tbsp olive oil; 1 lemon'),
  recipe('Shrimp fried rice', 25, 4, [440, 27, 58, 11], 'shellfish egg soy wheat gluten', '1 lb shrimp; 3 cups cooked rice; 2 eggs; 2 tbsp soy sauce; 1 cup peas'),
  recipe('Garlic prawn linguine', 25, 4, [510, 30, 64, 14], 'shellfish wheat gluten', '1 lb prawns; 12 oz linguine; 4 cloves garlic; 3 tbsp olive oil'),
  recipe('Clam chowder', 45, 6, [380, 18, 36, 18], 'shellfish milk', '2 cans clams; 1 lb potatoes; 2 cups milk; 1 onion; 2 tbsp butter'),
  recipe('Peanut noodles', 20, 4, [530, 18, 68, 21], 'peanut soy wheat gluten', '12 oz spaghetti; 1/2 cup peanut butter; 3 tbsp soy sauce; 1 lime; 1 cucumber'),
  recipe('Cashew chicken', 30, 4, [480, 36, 24, 27], 'treeNut soy wheat gluten meat', '1 1/2 lb chicken breast; 1 cup cashews; 3 tbsp soy sauce; 1 red bell pepper'),
  recipe('Pesto pasta', 20, 4, [570, 18, 66, 26], 'treeNut milk wheat gluten', '1 lb penne; 2 cups basil; 1/3 cup walnuts; 1/2 cup parmesan cheese; 1/4 cup olive oil'),
  recipe('Red lentil curry', 35, 4, [410, 20, 56, 12], '', '1 1/2 cups red lentils; 1 can coconut milk; 1 onion; 2 tbsp curry powder; 1 can diced tomatoes'),
  recipe('Chickpea and spinach stew', 30, 4, [360, 16, 50, 11], '', '2 cans chickpeas; 6 cups spinach; 1 can diced tomatoes; 1 onion; 2 tbsp olive oil'),
  recipe('Black bean tacos', 20, 4, [390, 15, 62, 10], '', '2 cans black beans; 8 corn tortillas; 1 avocado; 1 lime; 2 cups cabbage'),
  recipe('Quinoa and black bean bowl', 30, 4, [450, 18, 70, 12], '', '1 1/2 cups quinoa; 1 can black beans; 1 cup corn; 1 avocado; 1 lime'),
  recipe('Tofu and vegetable rice bowl', 35, 2, [470, 28, 58, 15], 'soy wheat gluten', '14 oz firm tofu; 1 cup rice; 2 cups broccoli; 2 tbsp soy sauce; 1 carrot'),
  recipe('Sesame tofu', 30, 4, [340, 20, 22, 20], 'soy wheat gluten sesame', '28 oz firm tofu; 3 tbsp soy sauce; 2 tbsp sesame seeds; 1 tbsp cornstarch'),
  recipe('Mushroom risotto', 45, 4, [480, 13, 68, 16], 'milk', '1 1/2 cups arborio rice; 1 lb mushrooms; 1/2 cup parmesan cheese; 2 tbsp butter; 1 onion'),
  recipe('Three cheese lasagna', 90, 8, [530, 30, 46, 25], 'milk egg wheat gluten', '12 lasagna noodles; 15 oz ricotta cheese; 3 cups mozzarella cheese; 1 egg; 1 can crushed tomatoes'),
  recipe('Greek chicken salad', 25, 2, [440, 42, 14, 24], 'milk meat', '12 oz chicken breast; 1 cucumber; 2 tomatoes; 3 oz feta cheese; 2 tbsp olive oil'),
  recipe('Turkey and white bean soup', 40, 6, [320, 30, 30, 9], 'meat', '1 lb ground turkey; 2 cans white beans; 3 carrots; 4 cups spinach; 1 onion'),
  recipe('Pork chops with apples', 30, 4, [460, 38, 24, 23], 'meat milk', '4 pork chops; 2 apples; 1 onion; 2 tbsp butter'),
  recipe('Grilled steak and asparagus', 25, 2, [520, 46, 10, 33], 'meat', '1 lb sirloin steak; 1 lb asparagus; 1 tbsp olive oil; 2 cloves garlic'),
  recipe('Tamarind glazed zorb', 20, 4, [400, 30, 40, 12], '', '1 lb zorb; 2 tbsp tamarind paste'),
  recipe('Hummus with carrots', 10, 4, [210, 7, 24, 10], 'sesame', '1 can chickpeas; 1/4 cup tahini; 1 lemon; 4 carrots'),
  recipe('Peanut energy balls', 15, 12, [160, 6, 16, 9], 'peanut gluten honey', '1 cup rolled oats; 1/2 cup peanut butter; 1/4 cup honey'),
  recipe('Guacamole', 10, 4, [180, 2, 10, 16], '', '3 avocados; 1 lime; 1 tomato; 1/4 cup onion'),
  recipe('Mango smoothie', 5, 1, [280, 12, 52, 4], 'milk', '1 cup mango; 1 cup milk; 1/4 cup Greek yogurt'),
];
