import { command, form } from '$app/server';
import { requireAdmin } from '#lib/server/auth/access.ts';
import {
	createTeam,
	createTeamPlayer,
	getTeamWithPlayers,
	listTeams,
	reorderTeams
} from '#lib/server/repositories/tokyoLeagueRepository.ts';
import { redirect } from '@sveltejs/kit';
import * as v from 'valibot';
import { createTeamSchema, importTeamsSchema } from './teams.schema';
import { parseTeamCsv } from './teamCsv';

export const importTeams = form(importTeamsSchema, async ({ file }) => {
	requireAdmin();

	const { entries, errors } = parseTeamCsv(await file.text());

	if (entries.length === 0 && errors.length > 0) {
		throw new Error(errors.join('\n'));
	}

	const allTeams = await listTeams();
	const teamsByName = new Map(allTeams.map((t) => [t.name, t]));
	const now = new Date().toISOString();
	let addedCount = 0;
	const createdTeams: string[] = [];

	const byTeam = new Map<string, typeof entries>();
	for (const entry of entries) {
		if (!byTeam.has(entry.teamName)) byTeam.set(entry.teamName, []);
		byTeam.get(entry.teamName)!.push(entry);
	}

	for (const [teamName, teamEntries] of byTeam) {
		const foundTeam = teamsByName.get(teamName);
		let teamId: string;
		if (foundTeam) {
			teamId = foundTeam.id;
		} else {
			teamId = await createTeam({ name: teamName, displayOrder: allTeams.length, now });
			createdTeams.push(teamName);
		}

		const existing = await getTeamWithPlayers(teamId);
		const existingNames = new Set(existing?.players.map((p) => p.name) ?? []);
		const newPlayers = teamEntries.filter((e) => !existingNames.has(e.playerName));
		const startOrder = existing?.players.length ?? 0;

		for (let i = 0; i < newPlayers.length; i++) {
			const p = newPlayers[i];
			await createTeamPlayer({
				teamId,
				name: p.playerName,
				gender: p.gender,
				displayOrder: startOrder + i,
				now
			});
			addedCount++;
		}
	}

	return { success: true, addedCount, createdTeams };
});

export const create = form(createTeamSchema, async ({ name, shortName, groupCode }) => {
	requireAdmin();
	const existing = await listTeams();
	const id = await createTeam({
		name,
		shortName: shortName?.trim() || null,
		groupCode: groupCode === 'A' || groupCode === 'B' ? groupCode : null,
		displayOrder: existing.length,
		now: new Date().toISOString()
	});
	redirect(303, `/teams/${id}`);
});

export const reorder = command(v.object({ ids: v.array(v.string()) }), async ({ ids }) => {
	requireAdmin();
	await reorderTeams(ids, new Date().toISOString());
});
