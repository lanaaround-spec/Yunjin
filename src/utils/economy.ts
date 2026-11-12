import { supabase } from "./supabase";
import type { User } from "../types";

export async function getOrCreateUser(userId: string): Promise<User> {
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (error) throw error;
  if (data) return data as User;

  const { data: newUser, error: insertError } = await supabase
    .from("users")
    .insert({ id: userId, berries: 1000 })
    .select()
    .single();

  if (insertError) throw insertError;
  return newUser as User;
}

export async function updateUser(userId: string, updates: Partial<User>) {
  const { error } = await supabase
    .from("users")
    .update(updates)
    .eq("id", userId);

  if (error) throw error;
}

export async function addBerries(userId: string, amount: number) {
  const user = await getOrCreateUser(userId);
  await updateUser(userId, { berries: user.berries + amount });
}

export async function removeBerries(userId: string, amount: number): Promise<boolean> {
  const user = await getOrCreateUser(userId);
  if (user.berries < amount) return false;
  await updateUser(userId, { berries: user.berries - amount });
  return true;
}