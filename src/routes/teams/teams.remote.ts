import { command, form } from '$app/server';
import { requireAdmin } from '#lib/server/auth/access.ts';
import {
	createTeam,
	importTeamsAndPlayers,
	listPlayersByTeamIds,
	listTeams,
	reorderTeams
} from '#lib/server/repositories/tokyoLeagueRepository.ts';
import { redirect } from '@sveltejs/kit';
import * as v from 'valibot';
import { createTeamSchema, importTeamsSchema } from './teams.schema';
import { parseTeamCsv } from './teamCsv';
import { teamsChanged } from '#lib/server/realtime/liveChanges.ts';

export const importTeams = form(importTeamsSchema, async ({ file }) => {
	requireAdmin();

	const { entries, errors } = parseTeamCsv(await file.text());

	if (entries.length === 0 && errors.length > 0) {
		throw new Error(errors.join('\n'));
	}

	const allTeams = await listTeams();
	const teamsByName = new Map(allTeams.map((t) => [t.name, t]));

	const byTeam = new Map<string, typeof entries>();
	for (const entry of entries) {
		if (!byTeam.has(entry.teamName)) byTeam.set(entry.teamName, []);
		byTeam.get(entry.teamName)!.push(entry);
	}

	// 既存チームの選手は 1 回で引き、書き込みは最後に 1 回の batch にまとめる
	const existingTeamIds = [...byTeam.keys()]
		.map((name) => teamsByName.get(name)?.id)
		.filter((id): id is string => !!id);
	const playersByTeamId = await listPlayersByTeamIds(existingTeamIds);

	const newTeams: { id: string; name: string; displayOrder: number }[] = [];
	const players: Parameters<typeof importTeamsAndPlayers>[0]['players'] = [];
	for (const [teamName, teamEntries] of byTeam) {
		let teamId = teamsByName.get(teamName)?.id;
		if (!teamId) {
			teamId = crypto.randomUUID();
			newTeams.push({
				id: teamId,
				name: teamName,
				displayOrder: allTeams.length + newTeams.length
			});
		}

		const existing = playersByTeamId.get(teamId) ?? [];
		const existingNames = new Set(existing.map((p) => p.name));
		const newPlayers = teamEntries.filter((e) => !existingNames.has(e.playerName));
		newPlayers.forEach((p, i) =>
			players.push({
				teamId,
				name: p.playerName,
				gender: p.gender,
				displayOrder: existing.length + i
			})
		);
	}

	await importTeamsAndPlayers({ newTeams, players, now: new Date().toISOString() });
	teamsChanged();
	const addedCount = players.length;
	const createdTeams = newTeams.map((team) => team.name);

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
	teamsChanged();
	redirect(303, `/teams/${id}`);
});

export const reorder = command(v.object({ ids: v.array(v.string()) }), async ({ ids }) => {
	requireAdmin();
	await reorderTeams(ids, new Date().toISOString());
	teamsChanged();
});
