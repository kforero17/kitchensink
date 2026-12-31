/** What a person may need to avoid. Wheat also counts as gluten, and shellfish includes clams, squid and other mollusks. */
export const TRAITS = [
  'milk', 'egg', 'fish', 'shellfish', 'treeNut', 'peanut', 'wheat', 'gluten', 'soy', 'sesame', 'meat', 'honey',
] as const;
export type Trait = (typeof TRAITS)[number];

export type FoodTraits = {
  contains?: readonly Trait[];
  /** Depends on the brand or recipe, as with the milk in dark chocolate. */
  may?: readonly Trait[];
  names: string;
};

/**
 * Names are separated by commas, and the longest one that fits wins, so "peanut butter" is not butter.
 * A word that is not here and is not a `PLAIN_WORDS` entry makes the whole line uncertain.
 */
export const DIETARY_FOODS: readonly FoodTraits[] = [
  // Milk
  {
    contains: ['milk'],
    names: `milk, buttermilk, butter, evaporated, longhorn, longhorn cheese, blue cheese, butter flavor, ghee, cream, half and half, creme fraiche, creme, yogurt, yoghurt, kefir, whey,
      casein, curd, cheese curd, custard powder, dulce de leche, cheese, cheddar, parmesan, parmigiano, reggiano, pecorino, romano,
      mozzarella, feta, ricotta, monterey jack, pepper jack, colby jack, colby, jack, goat cheese, chevre, gorgonzola, roquefort,
      stilton, brie, camembert, provolone, gouda, cotija, queso, queso fresco, fontina, swiss, gruyere, emmental, havarti, muenster,
      manchego, asiago, mascarpone, halloumi, paneer, burrata, neufchatel, boursin, velveeta, cheez whiz, american cheese,
      cottage cheese, cream cheese, philadelphia, quark, labneh, eagle brand, dream whip, sweetened condensed, evaporated milk,
      milk powder, buttermilk powder, malted milk, milk chocolate, white chocolate, butterscotch, butterscotch chip, toffee,
      heath bar, caramel, dairy, crema, ranch, ranch dressing, hidden valley, blue cheese dressing, clotted cream, tzatziki, raita`,
  },
  { contains: ['milk'], may: ['egg', 'treeNut', 'peanut', 'wheat', 'soy'], names: 'ice cream, gelato, frozen yogurt' },
  { contains: ['milk', 'egg'], may: ['wheat'], names: 'custard, creme anglaise, hollandaise, caesar dressing, eggnog' },
  { contains: ['milk', 'wheat'], may: ['meat', 'soy'], names: 'alfredo sauce, bechamel, cheese sauce, mac and cheese, macaroni and cheese' },
  { contains: ['milk', 'treeNut'], names: 'pesto, pesto sauce, basil pesto' },
  { may: ['milk', 'soy'], names: 'margarine, oleo, spread, butter substitute, cool whip, whipped topping, topping, coffee creamer, creamer, nondairy' },
  { may: ['milk', 'soy', 'treeNut', 'peanut', 'wheat'], names: 'candy, candy bar, bar, baking chip' },
  { may: ['milk', 'soy', 'treeNut', 'peanut'], names: 'chocolate, dark chocolate, bittersweet chocolate, semisweet chocolate, chocolate chip, chocolate syrup, hot chocolate, cacao nib, chip, morsel' },
  { may: ['milk', 'wheat'], names: 'frosting, icing, sherbet, creamed corn, cream style corn, mashed potato, instant pudding, pudding, pudding mix, artificial butter' },

  // Egg
  { contains: ['egg'], names: 'egg, egg white, egg yolk, yolk, egg wash, meringue, egg substitute, egg beater, albumen, omelet, omelette' },
  { contains: ['egg'], may: ['soy'], names: 'mayonnaise, mayo, hellmann mayonnaise, aioli, tartar sauce, thousand island dressing' },
  { contains: ['egg'], may: ['soy', 'milk'], names: 'miracle whip, salad cream' },
  { may: ['egg', 'meat', 'fish'], names: 'marshmallow, miniature marshmallow, mini marshmallow, marshmallow creme, marshmallow cream, marshmallow fluff' },

  // Fish and shellfish
  {
    contains: ['fish'],
    names: `fish, white fish, salmon, tuna, cod, haddock, halibut, tilapia, trout, bass, sea bass, snapper, mackerel, sardine, anchovy,
      anchovy paste, herring, catfish, flounder, sole, grouper, mahi, mahi mahi, swordfish, perch, pollock, monkfish, barramundi,
      branzino, turbot, eel, caviar, roe, bonito, bonito flake, dashi, fish sauce, nam pla, nuoc mam, fish stock`,
  },
  { contains: ['fish'], may: ['wheat', 'soy'], names: 'worcestershire, worcestershire sauce' },
  { contains: ['fish', 'egg', 'wheat'], may: ['shellfish', 'soy'], names: 'imitation crab, imitation crabmeat, surimi, crab stick' },
  {
    contains: ['shellfish'],
    names: `shellfish, seafood, shrimp, prawn, crab, crabmeat, crab meat, lobster, crawfish, crayfish, langoustine, clam, clam juice,
      mussel, oyster, scallop, squid, calamari, octopus, cuttlefish, snail, escargot, conch, abalone, shrimp paste`,
  },
  { contains: ['shellfish', 'wheat', 'soy'], names: 'oyster sauce' },
  { may: ['fish', 'shellfish', 'soy', 'wheat'], names: 'kimchi, curry paste, red curry paste, green curry paste, yellow curry paste, thai curry paste, xo sauce, sambal' },
  { contains: ['shellfish'], may: ['fish'], names: 'old bay sauce, cocktail shrimp, seafood stock' },

  // Nuts and seeds
  {
    contains: ['treeNut'],
    names: `almond, almond flour, almond meal, almond milk, almond butter, almond extract, almond paste, marzipan, walnut, pecan, cashew,
      cashew milk, cashew butter, cashew cream, pistachio, hazelnut, filbert, macadamia, macadamia nut, brazil nut, pine nut, pignoli,
      praline, amaretto, frangelico, amaretti, nut milk, nut butter`,
  },
  { contains: ['treeNut', 'milk'], may: ['soy'], names: 'nutella, hazelnut spread, chocolate hazelnut spread' },
  { contains: ['treeNut'], may: ['peanut'], names: 'nut, mixed nut' },
  { contains: ['peanut'], may: ['treeNut'], names: 'peanut' },
  { contains: ['peanut'], names: 'peanut butter, peanut oil, peanut sauce, satay sauce, satay, groundnut' },
  { contains: ['sesame'], names: 'sesame, sesame seed, sesame oil, tahini, tahini paste, hummus, zaatar, halva, furikake, everything bagel seasoning, gomasio' },

  // Wheat and gluten
  {
    contains: ['wheat'],
    names: `flour, floured, bread flour, cake flour, wheat, wheat flour, wheat germ, whole wheat, bran, wheat bran, semolina, durum, spelt, farro,
      kamut, bulgur, freekeh, einkorn, couscous, israeli couscous, pearl couscous, orzo, self rising, self raising, all purpose, wholemeal, ap flour, seitan,
      vital wheat gluten, cream of wheat, roux, matzo, matzo meal, udon, udon noodle, filo, phyllo, phyllo dough, filo pastry, bisquick,
      graham cracker, graham cracker crust, graham cracker crumb, graham, cracker, saltine, ritz, ritz cracker, pretzel, beer batter`,
  },
  { contains: ['wheat'], may: ['egg'], names: `pasta, spaghetti, penne, farfalle, bow tie, bow tie pasta, cavatappi, campanelle, ziti, bucatini,
      macaroni, macaroni noodle, elbow macaroni, linguine, linguini, fettuccine, fettuccini, rigatoni, tagliatelle, pappardelle,
      fusilli, rotini, lasagna, lasagne, lasagna noodle, noodle, vermicelli, angel hair, shell pasta, pasta shell, jumbo shell, ditalini,
      gemelli, tortellini, ravioli, manicotti, dumpling, orecchiette, conchiglie, ramen, ramen noodle, lo mein noodle, chow mein noodle, soba, soba noodle, gnocchi, wonton,
      wonton wrapper, egg roll wrapper, spring roll wrapper, dumpling wrapper, gyoza wrapper` },
  { contains: ['wheat', 'egg'], names: 'egg noodle, challah, brioche, ladyfinger' },
  { contains: ['wheat'], may: ['milk', 'egg', 'soy', 'sesame'], names: `bread, breadcrumb, bread crumb, breadstick, panko, panko breadcrumb,
      crouton, baguette, ciabatta, focaccia, sourdough, bun, hamburger bun, hot dog bun, roll, crescent roll, dinner roll, bagel,
      english muffin, muffin, pita, naan, flatbread, toast, texas toast, stuffing, stuffing mix, stove top, biscuit, biscuit mix,
      refrigerated biscuit, pizza dough, pizza crust, pie crust, pie shell, pastry, pastry shell, puff pastry, shortcrust pastry, crust, dough, tortilla, flour tortilla,
      wrap, batter, crumb, pancake mix, waffle, croissant, cornbread, corn bread, cornbread mix, corn muffin mix, jiffy, cereal` },
  { contains: ['wheat'], may: ['milk', 'egg', 'soy', 'treeNut', 'peanut'], names: `cake, cake mix, brownie, brownies, brownie mix, cookie, cookies,
      cookie dough, oreo, vanilla wafer, wafer, nilla wafer, gingersnap, shortbread, digestive biscuit, pound cake, angel food cake,
      sponge cake, donut, doughnut` },
  { contains: ['gluten'], names: 'barley, pearl barley, malt, malt vinegar, malt extract, barley malt, rye' },
  { contains: ['gluten'], may: ['wheat'], names: 'beer, ale, lager, stout, guinness, rye flour, rye bread' },
  { may: ['gluten', 'wheat'], names: 'oat, oatmeal, oat flour, oat bran, oat milk, rolled oat, porridge oat' },
  { may: ['wheat', 'milk', 'soy', 'treeNut', 'peanut', 'honey'], names: 'granola, muesli, granola bar, protein powder' },
  { may: ['gluten', 'wheat'], names: 'rice krispies, corn flake, cornflake, corn flake crumb, cornflake crumb, corn chex, rice chex, chex, cheerio, puffed rice, crispy rice cereal' },
  { may: ['wheat'], names: 'corn tortilla, tortilla chip, corn chip, taco shell, tostada, tostada shell, dorito, frito, french fry, hash brown, tater tot, potato chip, buckwheat noodle' },

  // Soy
  { contains: ['soy'], names: 'soy, soya, soybean, tofu, silken tofu, edamame, soy milk, soybean oil, textured vegetable protein, tvp, bean curd, natto' },
  { contains: ['soy', 'wheat'], names: 'soy sauce, shoyu, ponzu, ponzu sauce' },
  { contains: ['soy', 'wheat'], may: ['sesame', 'fish', 'shellfish'], names: 'teriyaki, teriyaki sauce, stir fry sauce, black bean sauce, sweet bean paste' },
  { contains: ['soy', 'wheat', 'sesame'], names: 'hoisin, hoisin sauce' },
  { contains: ['soy'], may: ['wheat'], names: 'tamari, tempeh, liquid amino, coconut amino, doubanjiang, chili bean paste, fermented black bean' },
  { contains: ['soy'], may: ['gluten', 'wheat'], names: 'miso, miso paste, white miso, red miso, gochujang, doenjang' },
  { may: ['soy'], names: 'vegetable oil, salad oil, cooking oil, shortening, crisco, vegetable shortening, cooking spray, nonstick cooking spray, nonstick spray, pam, lecithin, oil spray, wesson oil' },

  // Meat
  {
    contains: ['meat'],
    names: `meat, beef, steak, sirloin, ribeye, brisket, chuck, chuck roast, chuck steak, pot roast, rump, rump roast, rib roast, prime rib, short rib, sparerib, spare rib, rib, hamburger, hamburg, ground round, stew meat, shank, flank steak, skirt steak,
      flat iron steak, round steak, oxtail, veal, pork, pork chop, pork loin, pork butt, pork shoulder, tenderloin, loin, lamb chop, veal chop, cutlet, canadian bacon, ham, ham hock, hock,
      ham bone, bacon, bacon bit, bacon grease, bacon fat, bacon dripping, dripping, pancetta, prosciutto, guanciale, salt pork, lard, suet, tallow, schmaltz,
      lamb, leg of lamb, mutton, goat, venison, deer, bison, rabbit, chicken, chicken breast, chicken thigh, chicken wing, drumstick, thigh, wing, breast,
      broiler, fryer, hen, turkey, duck, duck fat, goose, quail, poultry, giblet, liver, kidney, gizzard, chicken fat, ground chuck, gelatin, gelatine,
      jello, jell o, collagen, bone marrow, demi glace, corned beef, pastrami, roast beef`,
  },
  { contains: ['meat'], may: ['milk', 'wheat', 'soy'], names: `sausage, italian sausage, breakfast sausage, smoked sausage, chorizo, kielbasa,
      bratwurst, andouille, salami, pepperoni, hot dog, frank, frankfurter, wiener, bologna, mortadella, spam, lunch meat, lunchmeat, meatball, chipped beef, pate` },
  { contains: ['meat'], may: ['wheat', 'milk', 'soy'], names: `bone broth, beef stock, beef broth, chicken stock, chicken broth, turkey stock, turkey broth, veal stock, beef bouillon, chicken bouillon, beef bouillon cube, chicken bouillon cube, beef stock cube, chicken stock cube,
      chicken bouillon granule, beef bouillon granule, au jus, beef gravy, chicken gravy, turkey gravy, chicken consomme, beef consomme` },
  { contains: ['meat', 'milk', 'wheat'], may: ['soy', 'egg'], names: 'cream of chicken soup, cream of chicken, chicken noodle soup' },

  // Mixtures that differ by brand
  { may: ['meat', 'wheat', 'milk', 'soy', 'fish'], names: 'broth, stock, bouillon, bouillon cube, stock cube, stock powder, bouillon granule, consomme, gravy, gravy mix, soup, soup mix, onion soup, onion soup mix, onion soup, tomato soup, condensed soup' },
  { may: ['wheat', 'milk', 'soy'], names: 'vegetable broth, vegetable stock, veggie broth, veggie stock, vegetable bouillon, vegetable bouillon cube, vegetable stock cube, mushroom broth, mushroom stock, better than bouillon vegetable' },
  { contains: ['milk', 'wheat'], may: ['soy', 'meat'], names: 'cream of mushroom soup, cream of mushroom, cream of celery soup, cream of celery, cream soup, cream of potato soup, cream of broccoli soup, cheese soup, cheddar cheese soup' },
  { may: ['wheat', 'soy', 'fish', 'milk'], names: 'barbecue sauce, bbq sauce, barbeque sauce, steak sauce, a sauce, chili sauce, sweet chili sauce, sweet and sour sauce, duck sauce, enchilada sauce, cocktail sauce, buffalo sauce, buffalo wing sauce, sauce, mix, seasoning mix, seasoning packet, seasoning salt, taco seasoning, taco seasoning mix, taco sauce, chili seasoning, meat tenderizer, liquid smoke, accent, adobo sauce, marinade, mole' },
  { may: ['milk', 'egg', 'fish', 'soy', 'wheat', 'sesame', 'honey'], names: 'salad dressing, dressing, italian dressing, italian salad dressing, french dressing, catalina dressing, vinaigrette, dressing mix, italian dressing mix, dip, onion dip' },
  { may: ['milk', 'meat', 'soy'], names: 'spaghetti sauce, pasta sauce, pizza sauce, marinara, marinara sauce, refried bean, baked bean, pork and bean, vodka sauce' },
  { may: ['egg', 'soy', 'milk', 'wheat'], names: 'veggie burger, plant based meat, plant based beef, impossible beef, beyond beef, vegan sausage' },
  { may: ['wheat'], names: 'baking powder, powdered sugar substitute, mustard blend, curry powder blend, asafoetida, chili bean, artificial sweetener, pie filling, fruit pie filling, apple pie filling, cherry pie filling' },
  { contains: ['honey'], names: 'honey, honeycomb' },
  { contains: ['honey'], may: ['wheat', 'egg'], names: 'honey mustard, honey mustard dressing' },

  // Without any of these traits
  {
    names: `water, ice, ice cube, club soda, soda water, sparkling water, seltzer, tonic, ginger ale, cola, coke, sprite, lemonade, limeade, burgundy, liqueur, orange juice concentrate, coffee, espresso,
      tea, green tea, matcha, juice, wine, sherry, cooking sherry, shaoxing, mirin, sake, brandy, rum, vodka, gin, tequila, bourbon, whiskey, whisky,
      cognac, kahlua, vermouth, marsala, port, triple sec, grand marnier, orange liqueur, kirsch, cider, apple cider, champagne, prosecco, kombucha`,
  },
  {
    names: `salt, pepper, black pepper, white pepper, peppercorn, garlic salt, onion salt, celery salt, celery seed, garlic powder, onion powder, onion flake, seasoned salt,
      cinnamon, cinnamon stick, allspice, nutmeg, mace, clove, cardamom, cardamon, ginger, paprika, cumin, coriander, turmeric, tumeric, cayenne, chili powder, chilli powder,
      chili flake, chilli flake, red pepper flake, crushed red pepper, curry powder, curry, garam masala, five spice, chinese five spice, fennel, fennel seed, fenugreek, saffron, sumac, star anise, anise,
      aniseed, caraway, caraway seed, juniper, dill, dill weed, dill seed, oregano, marjoram, thyme, rosemary, sage, basil, bay, bay leaf, tarragon, parsley, cilantro,
      mint, peppermint, chive, savory, herb, italian seasoning, poultry seasoning, pumpkin pie spice, apple pie spice, pickling spice, mixed spice, spice, old bay, old bay seasoning, cajun, cajun seasoning,
      creole seasoning, italian herb, herbes de provence, jerk seasoning, lemon pepper, seasoning, bouquet garni, lemongrass, kaffir lime leaf, curry leaf, chipotle, ancho, chipotle in adobo, msg, dry rub, epazote`,
  },
  {
    names: `sugar, fructose, brown sugar, powdered sugar, confectioners sugar, icing sugar, caster sugar, demerara, turbinado, muscovado, molasses, treacle, maple syrup, corn syrup,
      karo, karo syrup, golden syrup, agave, agave nectar, syrup, simple syrup, stevia, erythritol, monk fruit, monkfruit, sweetener, splenda, sugar substitute, equal, sweet and low, xylitol, allulose, vanilla, vanilla extract, vanilla bean, vanilla bean paste,
      vanilla flavoring, lemon extract, orange extract, peppermint extract, maple extract, maple flavoring, coconut extract, rum extract, food coloring, food color, coloring, cocoa, cocoa powder, cacao, cacao powder, baking soda, bicarbonate, soda, cream of tartar, yeast,
      cornstarch, corn starch, cornflour, arrowroot, arrowroot powder, tapioca, tapioca starch, tapioca flour, potato starch, xanthan gum, guar gum, agar, agar agar, pectin, sure jell, citric acid, alum, paraffin, nutritional yeast, sprinkle, jam, jelly, preserve, marmalade, kool aid, vinegar powder`,
  },
  {
    names: `oil, olive oil, canola, canola oil, avocado oil, sunflower oil, safflower oil, grapeseed oil, rapeseed oil, corn oil, coconut oil, neutral oil, coconut butter, cocoa butter, vinegar, white vinegar, rice vinegar, rice wine vinegar,
      wine vinegar, cider vinegar, apple cider vinegar, balsamic, balsamic vinegar, balsamic glaze, mustard, dijon, dijon mustard, dry mustard, mustard seed, mustard powder, ketchup, catsup, hot sauce, tabasco, sriracha, salsa, salsa verde, picante, picante sauce,
      harissa, horseradish, wasabi, chutney, mango chutney, relish, pickle, pickle relish, caper, olive, tapenade, pimento, pimiento, sauerkraut, tomato sauce, tomato paste, tomato puree, tomato juice, v, passata, applesauce, cranberry sauce, lemon juice, lime juice, coconut water, guacamole, pico de gallo, rose water, orange blossom water`,
  },
  {
    names: `onion, celery rib, rib celery, rib of celery, chestnut, water chestnut, shallot, garlic, scallion, green onion, spring onion, leek, ramp, carrot, celery, celeriac, celery root, tomato, tomatoes, cherry tomato, tomatillo, potato, sweet potato, yam, bell pepper, red pepper, green pepper, capsicum, jalapeno,
      serrano, habanero, scotch bonnet, poblano, anaheim, banana pepper, fresno, fresno chile, fresno chili, birds eye chile, birds eye chilli, black olive, kalamata olive, pepperoncini, guajillo, chile, chili, chilli, chilies, chillies, chilli pepper, chili pepper, cucumber, zucchini, courgette, squash, butternut squash, acorn squash, spaghetti squash, kabocha, pumpkin, eggplant, aubergine, spinach,
      kale, chard, swiss chard, collard, collard green, mustard green, turnip green, beet green, greens, green, arugula, rocket, watercress, lettuce, romaine, iceberg, iceberg lettuce, radicchio, endive, escarole, frisee, mesclun, spring mix, salad green, salad, microgreen, cabbage, napa, coleslaw, coleslaw mix, slaw, slaw mix, bok choy, brussels sprout, brussel sprout,
      sprout, bean sprout, alfalfa sprout, broccoli, broccolini, broccoli rabe, cauliflower, cauliflower rice, asparagus, artichoke, artichoke heart, okra, beet, beetroot, turnip, rutabaga, swede, parsnip, radish, daikon, jicama, kohlrabi, fennel bulb, mushroom, portobello, shiitake, cremini, enoki, oyster mushroom, porcini, chanterelle, truffle, corn, sweetcorn, corn on the cob, hominy, baby corn,
      grits, polenta, cornmeal, corn meal, masa, masa harina, popcorn, water chestnut, bamboo shoot, heart of palm, palm heart, nori, seaweed, kelp, kombu, wakame, vegetable, mixed vegetable, plantain, cassava, yuca, taro, lotus root, rhubarb, nopales, giardiniera, ro tel, rotel`,
  },
  {
    names: `bean, green bean, black bean, kidney bean, pinto bean, pinto, cannellini, navy bean, great northern bean, northern bean, white bean, butter bean, lima bean, lima, fava bean, broad bean, mung bean, adzuki bean, wax bean, french bean, runner bean,
      chickpea, garbanzo, garbanzo bean, garbanzo flour, chickpea flour, gram flour, besan, lentil, lentil pasta, chickpea pasta, pea, split pea, black eyed pea, snow pea, snap pea, sugar snap pea, sugar snap, petits pois, pigeon pea, mangetout,
      rice, brown rice, wild rice, rice flour, brown rice flour, sweet rice flour, rice noodle, rice vermicelli, rice paper, rice paper wrapper, rice cake, minute rice, quinoa, millet, amaranth, teff, sorghum, buckwheat, buckwheat flour, buckwheat groat, corn flour, potato flour, cassava flour, coconut flour, tapioca pearl, glass noodle, cellophane noodle, bean thread, sweet potato noodle, kelp noodle, shirataki, shirataki noodle`,
  },
  {
    names: `fruit, apple, crabapple, crab apple, pear, orange, mandarin, mandarin orange, tangerine, clementine, lemon, lime, grapefruit, banana, avocado, strawberry, blueberry, raspberry, blackberry, cranberry, berry, cherry, maraschino cherry, maraschino, grape, raisin, sultana,
      currant, date, medjool, medjool date, fig, prune, plum, peach, nectarine, apricot, mango, pineapple, craisin, papaya, kiwi, melon, cantaloupe, honeydew, watermelon, pomegranate, pomegranate molasses, pomegranate seed, pomegranate aril, passion fruit, persimmon, lychee, guava, dragon fruit, tamarind, tamarind paste, coconut, coconut milk,
      coconut cream, cream of coconut, coconut sugar, coconut flake, cream of tartar, fruit cocktail, chia, chia seed, flax, flaxseed, flax seed, flaxseed meal, linseed, hemp seed, hemp heart, pumpkin seed, pepita, sunflower seed, poppy seed, poppyseed, poppy, psyllium, psyllium husk, nutmeg, jackfruit, quince, yuzu`,
  },
];

/** Words about size, form, amount or preparation, which say nothing about what a food contains. */
export const PLAIN_WORDS = `
  a about accompaniment active actual add added additional adjust aged all allow alternative alternately amount an and angle another any approx approximately are aroma artificial as asian assorted at available away
  baked ball bag bake barely base basic batch be before best big bit bite blade blanched blend blended bloom boil boiled boiling bone boned boneless both bottle bottled bottom bought bowl box brand breakfast brewed bright broiled broken brown browned bruised brush brushing buds bulb bulk bunch bundle but buy by
  c can canned cap carton case center charred chilled chiffonade chinese choice choose chopped chop chunk chunky clean cleaned coarse coarsely coat coating cob cold color colour combination condensed container cook cooked cooking cool cooled core cored cover covering creamy crisp crispy crosswise crumbled crumbly crunchy crushed cube cubed cup curly cut check
  dash day decorate decoration deep defrosted degree dehydrated deseeded desired deveined diagonal diagonally diameter dice diced different dinner discard discarded dissolved diet divide divided do dot double drain drained dredging dressed dried drizzle drizzling drop dry dusting dutch diy
  each ear easy eater eating edge eighth either else en english enough ensure envelope equivalent especially etc european even evenly ex extra eye
  family fashioned fat fat-free favorite few fiber fill filled fillet filet fine finely finish finishing firm firmly first flake flaked flaky flat flavor flavored flavorful flavoring flavour flesh floret floweret fluid for four free freeze french fresh freshly freeze-dried fried from frond frozen fry frying full fully
  g gallon garnish garnishing gently german giant glass glaze glazed gluten-free good grain gram granular granulated granule grate grated grease greasing great greek grill grilled grilling grind ground
  half halve halved hand handful hard hard-boiled hass head heaping heaped heart heat heated heavy heirloom high high-quality hint homemade hot husk husked hulled hungarian
  i if immersion in inch including indian individual ingredient inner inside instant instruction into irish is it italian its
  jar japanese juiced juicy julienne julienned jumbo just
  kernel kg kind knob knox korean kosher
  lacinato large layer lb lbs leaf leave leaf-only lean least left leftover leg length lengthwise less level lid light lightly like link liquid list lite little loaf log long loose loosely low low-fat lower lukewarm lump label
  made mashed matchstick maybe measure measured measurement medium mexican melted melt melting mild mini miniature mince minced mixed mixture ml moist moroccan more most mm mug mesh
  natural necessary need needed new nice no non nonfat nonstick not note number
  of off old omit on one only optional option or organic original other ounce out over own oz organic-style
  pack package packaged packed packet pan part partially pasteurized paste pat patted pc peel peeled per perfect persian person pickled pie piece pinch pint pit pitted pkg pkt place plain plus pod portion possible pouch pound pounded powder powdered prefer preferably preferred prepared press pressed process processed pulp pure pureed puree purple purchased put prettier
  qt quality quantity quart quarter quartered quick quick-cooking
  rack rasher raw ready real recipe reconstituted red reduced reduced-fat refrigerated regular remaining removed remove rehydrated reserve reserved reserving rind rinse rinsed ring ripe roasted roasting rolled rolling room root rotisserie rough roughly round rounded russet richer
  s salted sandwich sauteed save scant scored scrubbed sea season seasoned section see seed seeded seedless segment semi separate separated serve serving several shape shaved shaving shell shelled shoot short shot shred shredded shucked side sifted simmered similar size sized skewer skim skimmed skin skinless skinned skinny slab slice sliced slicing slightly slit sliver slivered small smashed smoked smooth smoky snipped so soaked sodium soft softened some spanish spear spicy splash split spoon spoonful spray sprig sprinkling square squeeze squeezed stale stalk standard steamed steel stem stemmed stick sticky still stir stoned store store-bought strained streaky strength strip strong style such substitute super sweet sweetened sour sauteing strainer sub
  t tablespoon taste tasting tbs tbsp teaspoon temperature tender texas than thai that thaw thawed the then thick thickly thickness thin thinly this three tidbit tiny tip to toasted together top torn total toss trim trimmed tsp tub tube turkish two type texture
  unbaked unbleached uncooked under undrained unflavored unpeeled unsalted unsifted unseasoned unsweetened until up use used using usual
  variety very vine vs
  warm warmed wash washed wax wedge weight well wheel when whip whipped whipping white whole wide will with within without works wrapped
  x yellow yield you young your yukon zest zested
  acting baby baking beaten bella black blue button calorie cane canning clarified clear colored concentrate count cracked crisply crookneck dark desiccated deboned delicious direction dish distilled doz fire garden gal generous house jigger kalamata king kuri liter make loave many marinated may med much oven pared party patty pearl pink popped pt puy precooked raising riced roast scalded scrambled sectioned set shaped sheet shoulder single solid soured special spiral sq starter stew stewed stewing stiff stiffly string summer sun sundried superfine table tall tart thickened tinted twist unbeaten undiluted virgin whatever winter braising
  gala fuji honeycrisp granny smith macintosh navel meyer roma campari vidalia maui gold golden bing english-style basmati jasmine arborio long-grain short-grain wild caught farmed atlantic sockeye pacific yellowfin free-range grass-fed lengthways deep-fried crinkle minute dollop cooker slow rustic mature sharp vegan vegetarian
`;
