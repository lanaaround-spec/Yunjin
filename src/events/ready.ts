import { Client, Events } from "discord.js";

export function registerReadyEvent(client: Client): void {
  client.once(Events.ClientReady, (readyClient) => {
    console.info(`Discord bot is online as ${readyClient.user.tag}`);
  });
}
