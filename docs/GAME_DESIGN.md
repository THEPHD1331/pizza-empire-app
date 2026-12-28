# Pizza Empire - From Dough to Dynasty

## Phase 08 play

Progress & saves shows milestones, orders, statistics and the pizza menu. Tutorial hints can be hidden, skipped or revisited. Local saves autosave during play and can be saved or loaded manually. Restored games open paused. New game requires confirmation. Mobile controls support portrait and landscape.


## Phase 07 play

Open Edit layout during play to pause the clock and edit the restaurant. Select a catalogue item and a floor tile, rotate the preview and confirm when it is green. Use Select / move to change or sell an eligible object. Structural controls change the name and palette, paint individual floor tiles, place partitions and purchase adjacent expansions. New prep and oven stations are available to chefs. Storage, packaging and pickup counters share the finished-pizza shelf and service mechanics.


## Current direction — single pizza and expansion

Play uses one pizza with no ingredient collection or restocking. Earn coins, hire staff, expand the restaurant, add tables and upgrade automation. The seven proposed stages run from street stall to global empire. The current build supports one expandable location and human automation. Delivery, industrial production and multiple locations remain future work. Earlier design details below are historical.


## The player experience

Grow one small pizzeria from a hands-on kitchen into a shop that a trained team can operate. The player can step back into any job, observe queues and improve the floor plan. The appeal comes from seeing people and pizzas move through a restaurant that the player designed.

**Current tutorial.** Little Olive starts as an 8 x 8 room with 150 coins, a three-slot bag, a store, a prep table, a brick oven and a takeaway counter. Two dough, two tomato sauce and two cheese units cover two Margheritas. Regular customers arrive on foot. The player handles each order.

## First release design

Player movement, production, stock management and takeaway service are playable. Staff, dine-in and construction follow later.

### A. Player and interactions

Move in eight directions with WASD, arrows or a landscape touch stick. Normalize diagonals and respect wall, equipment and shop boundaries. Choose one nearby eligible station predictably. Highlight it and show the action before E or a touch button requests it. Verify eligibility again in the simulation. Show carried items, capacity and feedback for blocked actions. The green tiles show where to stand. A highlighted station and contextual button identify the current action. The welcome mat is the shared arrival and departure point for takeaway customers. Quick feet increases walking speed. Bigger bag adds a carrying slot per level. Quick hands shortens interaction cooldowns.

### B. Production and money

Pick the next missing ingredient at the store. Raw items in the bag or on the table count toward the selected recipe. The final drop consumes the entire recipe once and starts prep. Collect the base, load the oven, collect the baked pizza and take it to the counter. Accept the front ticket, serve its matching pizza and collect payment once. Generic pizzas can be made ahead of time.

| Recipe | Sales required | Extra ingredients beyond one dough, sauce and cheese | Prep | Base oven | Sale |
| --- | ---: | --- | ---: | ---: | ---: |
| Margherita | 0 | None | 2 s | 4 s | 22 |
| Extra Cheese | 1 | Cheese | 2.25 s | 4.5 s | 29 |
| Pepperoni | 2 | Pepperoni | 2.5 s | 4.75 s | 34 |
| Paneer | 3 | Paneer, capsicum | 2.75 s | 5 s | 40 |
| Farmhouse vegetable | 4 | Mushroom, onion, capsicum | 3 s | 5.5 s | 46 |

Each shelf holds one item. Finished work stays in its slot while the shelf is full. Food never burns. Oven upgrades raise capacity from one to two to three slots and cut the original cooking time by 20% and 35% respectively, rounded up to a whole tick. Current jobs keep their deadlines. Quality is recipe metadata for future systems.

A replacement Margherita costs 7 coins. Open Kitchen to buy individual ingredients, select an unlocked recipe, upgrade or review transactions. At insufficient funds, Stock offers a free refill covering only the deficit for one Margherita, counting store, staged and carried ingredients. Return any extras before switching recipes. The refill grants no coins. Revenue and expenses use integer coins. Refill stock buys only the missing dough, sauce and cheese up to five each in a single transaction. Salary rules arrive with hiring.

### C. Staff and automation

After six paid orders, hire a chef for 65 coins. A hired chef unlocks the cashier for 45 coins. The chef collects, prepares, bakes and shelves food. The cashier accepts, serves shelved food and collects payment. Staff can be assigned work areas and priorities, trained with task experience or dismissed. Salaries are charged every 60 simulated seconds and scale with level. Unpaid workers pause and retry each second. Interrupted items go to recovery inventory. Inventory workers, waiters and cleaners remain future work.

### D. Customers and service

Three guests can queue. The front customer places an order and those behind show their requests. Accepting selects the requested recipe when no raw ingredients are carried or staged. A waiting guest can leave if patience expires. The player can stock a spare baked pizza on the counter with R. Matching stock can serve a future ticket without cooking again.

Customers initially order one pizza. New guest types join the mix after 3, 6, 10 and 15 paid orders respectively for office workers, families, premium guests and critics. Orders capture the menu price on creation. A correct handoff stops the patience timer and enables a separate payment action. Wait time, accuracy and quality determine satisfaction. Reputation starts at 50 and changes by up to two points per service. A cancellation costs one point. Demand also follows progression, the queue and a repeating four-period day. Dine-in service and seating are future work.

### E. Layout and expansion

Offer a catalogue for production, service, seating, decor and structural changes. Preview price, footprint, orientation and validity on the grid. Before a purchase, move, rotation, sale or expansion, check funds, occupancy, ownership, unlocked floor, doors, interaction tiles and required paths. A rejected edit preserves the layout and balance. Preserve access to every essential job and keep active work safe.

## Progression and boundaries

Learn carrying and prep, complete a manual sale, serve takeaway orders, hire the first chef and cashier, open dining, staff all remaining jobs, then expand and optimize. Teach one objective at a time. Local saves will preserve orders, work, inventory, layout, progression and money. Cloud sync will be optional.

The first release excludes multiple locations, delivery networks, robotics, factories, franchises, multiplayer, competitive leaderboards, advertising and real-money purchases. No offline earnings are planned for the initial save system.

## Release definition of done

A new player can make a sale by hand, serve autonomous takeaway and dine-in customers, reach full staff operation through ordinary play, change the layout without breaking access, and reload a local save without lost items or duplicate payments. Verify installation, strict types, tests, production build and real browser flows including offline local play. Record measured limitations and any skipped checks.

