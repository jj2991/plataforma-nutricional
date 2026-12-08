import type { FoodSnapshot, MealItem } from "../src";
// Valores TACO 4ª ed. por 100 g (conferidos na tabela publicada)
export const ARROZ: FoodSnapshot = { foodId: "taco:3", name: "Arroz, tipo 1, cozido", source: "TACO", sourceRef: "TACO #3", preparation: "cozido", basisGrams: 100, nutrients: { energy_kcal: 128, protein_g: 2.5, carbohydrate_g: 28.1, lipids_g: 0.2, dietary_fiber_g: 1.6 } };
export const FEIJAO: FoodSnapshot = { foodId: "taco:561", name: "Feijão, carioca, cozido", source: "TACO", sourceRef: "TACO #561", preparation: "cozido", basisGrams: 100, nutrients: { energy_kcal: 76, protein_g: 4.8, carbohydrate_g: 13.6, lipids_g: 0.5, dietary_fiber_g: 8.5 } };
export const FRANGO: FoodSnapshot = { foodId: "taco:410", name: "Frango, peito, sem pele, grelhado", source: "TACO", sourceRef: "TACO #410", preparation: "grelhado", basisGrams: 100, nutrients: { energy_kcal: 159, protein_g: 32, carbohydrate_g: 0, lipids_g: 2.5, dietary_fiber_g: null } };
export const PAO: FoodSnapshot = { foodId: "taco:53", name: "Pão, trigo, francês", source: "TACO", basisGrams: 100, nutrients: { energy_kcal: 300, protein_g: 8, carbohydrate_g: 58.6, lipids_g: 3.1 }, measures: [{ label: "unidade", grams: 50 }] };
export const WHEY: FoodSnapshot = { foodId: "rot:1", name: "Whey protein concentrado", brand: "Marca X", source: "ROTULO", basisGrams: 30, nutrients: { energy_kcal: 120, protein_g: 24, carbohydrate_g: 3, lipids_g: 1.5 }, ingredients: ["proteína concentrada do soro do leite", "aromatizante", "lecitina de soja"], allergens: ["leite", "soja"] };

let n = 0;
export const item = (food: FoodSnapshot, quantity: number, unit: MealItem["unit"] = "g", measure?: MealItem["measure"]): MealItem => ({ id: `i${++n}`, food, quantity, unit, measure });
