import type { Recipe, RecipeId } from '../../models'
import type { IngredientId } from '../ingredients'
import { constructionConfig } from '../construction'

export const recipes: Record<RecipeId, Recipe> = {
  margherita: {
    id: 'margherita', name: 'Pizza', ingredients: {},
    prepTicks: 40, bakeTicks: 80, price: 22, unlockSales: 0,
    quality: 1, asset: 'basil', accent: '#438c45',
  },
}
export const starterRecipe = recipes.margherita
export function priceForExpansion(recipeId: RecipeId, expansionLevel: number) {
  const level = Number.isSafeInteger(expansionLevel) && expansionLevel > 0 ? expansionLevel : 0
  return Math.round(recipes[recipeId].price * constructionConfig.expansionPriceMultiplier ** level)
}
export function requirements(recipe: Recipe) {
  return Object.entries(recipe.ingredients) as [IngredientId, number][]
}
