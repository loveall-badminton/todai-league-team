import type { getTieAdminPage } from './tie.remote';

export type TieAdminPage = Awaited<ReturnType<typeof getTieAdminPage>>;
export type TieAdminTie = TieAdminPage['header']['tie'];
export type TieAdminLineup = TieAdminPage['lineups']['lineups'][number];
