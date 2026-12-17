import open from "../node_modules/open";
import { z } from "../node_modules/zod";
import { Flow, JSONRPCResponse } from "./lib/flow";
import { formatTimePlayed, loadModpacks, Modpack } from "./modpack";
import logger from "./lib/logger";

type Settings = {
	cfFolder?: string;
	sortBy?: string;
};

enum SortBy {
	Name = "name",
	TimePlayed = "timePlayed",
	GameVersion = "gameVersion",
	LastPlayed = "lastPlayed"
}

const sortFromLabels: Record<string, SortBy> = {
    "Name": SortBy.Name,
    "Time Played": SortBy.TimePlayed,
    "Game Version": SortBy.GameVersion,
    "Last Played": SortBy.LastPlayed
};

const events = ["launch_modpack", "context_menu", "open_modpack_folder"] as const;
type Events = (typeof events)[number];

const flow = new Flow<Events, Settings>("assets/curseforge-logo.png");

flow.on("query", (params) => {

	const [queryRaw = ""] = z.array(z.string()).parse(params);
	const query = queryRaw.trim().toLowerCase();
	const results = [];
	const modpacks = loadModpacks(flow.settings.cfFolder, query);
	const settings = flow.settings;
	const sortBy = sortFromLabels[settings.sortBy || "Name"] || SortBy.Name;

	logger.debug(`Query received: "${queryRaw}", parsed as "${query}". Found ${modpacks.length} modpacks matching the query.`);

	if (!modpacks || modpacks.length === 0) {
		logger.debug("No modpacks found matching the query.");
		flow.showResult({
			title: "No modpacks found",
			subtitle: "Please check your CurseForge folder path and try again.",
			iconPath: "assets/curseforge-logo.png",
			method: "Flow.Launcher.OpenSettingDialog"
		} as JSONRPCResponse<Events>);
		return;
	}

	for (const modpack of modpacks) {
		if (!modpack.name.toLowerCase().startsWith(query)) {
			continue;
		}

		results.push({
			title: modpack.name,
			subtitle: `${modpack.version ? `${modpack.version} | ` : ""}By ${modpack.author} | Time Played : ${formatTimePlayed(modpack.timePlayed)} | ${modpack.gameVersion}`,
			method: "launch_modpack",
			parameters: [modpack.guid, modpack.gameTypeId],
			iconPath: modpack.iconPath,
			context: [modpack, settings]
		} as JSONRPCResponse<Events>);
	}
	results.sort((a, b) => {
		const packA = a.context![0] as Modpack;
		const packB = b.context![0] as Modpack;
		switch (sortBy) {
			case SortBy.Name:
				return a.title.localeCompare(b.title);
			case SortBy.TimePlayed:
				return (packB.timePlayed || 0) - (packA.timePlayed || 0);
			case SortBy.GameVersion:
				return packB.gameVersion.localeCompare(packA.gameVersion);
			case SortBy.LastPlayed:
				return (packB.lastPlayed?.getTime() || 0) - (packA.lastPlayed?.getTime() || 0);
			default:
				return 0;
		}
	})

	flow.showResult(...results);
});

flow.on("context_menu", (params) => {
	const [modpack] = params[0] as [Modpack,Settings];
	const results = [] as JSONRPCResponse<Events>[];

	results.push({
		title: `Launch ${modpack.name}`,
		subtitle: `${modpack.version ? `${modpack.version} | ` : ""}By ${modpack.author} | Time Played : ${formatTimePlayed(modpack.timePlayed)} | ${modpack.gameVersion}`,
		method: "launch_modpack",
		parameters: [modpack.guid, modpack.gameTypeId],
		iconPath: modpack.iconPath
	} as JSONRPCResponse<Events>);

	results.push({
		title: `Open Folder`,
		subtitle: `Open the folder containing the modpack instance`,
		method: "open_modpack_folder",
		parameters: [modpack],
		iconPath: 'assets/folder.png'
	} as JSONRPCResponse<Events>);

	// TODO : Add the quickplay worlds when curseforge add deeplink's parameter for them
	/*const quickplayWorld = getQuickPlayWorlds(modpack, settings?.cfFolder || "")
	quickplayWorld.sort((a, b) => {
		return new Date(b.lastPlayedTime).getTime() -
			new Date(a.lastPlayedTime).getTime();
	}).forEach(world => {
		results.push({
			title: world.name,
			subtitle: `${world.type}${world.type === "multiplayer"? ` Ip: ${world.id}` : ''} | Last Played : ${new Date(world.lastPlayedTime).toLocaleString()}`,
			iconPath: world.iconPath
		} as JSONRPCResponse<Events>);
	 })*/

	flow.showResult(...results)
})

flow.on("open_modpack_folder", (params) => {
	const modpack = params[0] as Modpack;
	open(modpack.instanceFolder);
});

flow.on("launch_modpack", (params) => {
	const [guid, gameTypeId] = z.tuple([z.string(), z.number()]).parse(params);
	const launchUrl = `curseforge://launch-game?instanceId=${guid}&gameId=${gameTypeId}`;
	open(launchUrl);
});

flow.run();
