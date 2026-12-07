/**
 * Fallback photos used when a food or restaurant has no image of its own.
 * Matched by keywords in the name / category / description.
 */
const U = (id: string, w = 600, h = 400) =>
  `https://images.unsplash.com/${id}?w=${w}&h=${h}&fit=crop`

const RULES: Array<{ match: RegExp; id: string }> = [
  { match: /pizza/i, id: 'photo-1513104890138-7c749659a591' },
  { match: /burger|hamburger/i, id: 'photo-1568901346375-23c9450c58cd' },
  { match: /sandwich|bánh mì|banh mi/i, id: 'photo-1528735602780-2552fd46c7af' },
  { match: /pasta|spaghetti|carbonara|mì ý/i, id: 'photo-1612874742237-6526221588e3' },
  { match: /salad|vegan|healthy/i, id: 'photo-1512621776951-a57141f2eefd' },
  { match: /soup|phở|pho|noodle|bún|ramen|canh/i, id: 'photo-1547592166-23ac45744acd' },
  { match: /cupcake|bak|pastr/i, id: 'photo-1486427944299-d1955d23e34d' },
  { match: /cake|dessert|sweet|brownie|bánh/i, id: 'photo-1578985545062-69928b1d9587' },
  { match: /coffee|cà phê|cafe|café|latte/i, id: 'photo-1495474472287-4d71bcdd2085' },
  { match: /drink|juice|smoothie|tea|trà|milk/i, id: 'photo-1544145945-f90425340c7e' },
  { match: /breakfast|pancake/i, id: 'photo-1506084868230-bb9d95c24759' },
  { match: /grill|bbq|chicken|gà|meat|thịt|kebab/i, id: 'photo-1555939594-58d7cb561ad1' },
]

const DEFAULT_ID = 'photo-1504674900247-0877df9cc836'

export function getFallbackFoodImage(...hints: Array<string | null | undefined>): string {
  for (const hint of hints) {
    if (!hint) continue
    const rule = RULES.find((r) => r.match.test(hint))
    if (rule) return U(rule.id)
  }
  return U(DEFAULT_ID)
}

export const HERO_BACKGROUND_IMAGE = U(DEFAULT_ID, 1920, 900)
