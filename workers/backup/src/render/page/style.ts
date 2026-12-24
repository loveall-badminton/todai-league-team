/** 緊急パケットの印刷用スタイル(A4) */
export const STYLE = `
@page {
	size: A4;
	margin: 12mm;
}

body {
	font-family: 'Noto Sans JP', system-ui, sans-serif;
	font-size: 11pt;
	color: #111;
	margin: 0;
}

table {
	width: 100%;
	border-collapse: collapse;
	font-size: 9pt;
}

th,
td {
	border: 1px solid #333;
	padding: 3px 5px;
	text-align: left;
	vertical-align: top;
}

h1,
h2,
h3 {
	break-after: avoid;
}

.page-break {
	break-before: page;
}

.no-break {
	break-inside: avoid;
}

.critical {
	border: 2px solid #111;
	padding: 8px;
	margin: 8px 0;
}

.meta td:first-child {
	width: 12em;
	font-weight: 600;
}

ol.steps li {
	margin: 2px 0;
}

@page scoresheet {
	size: A4 landscape;
	margin: 10mm;
}

section.scoresheet {
	page: scoresheet;
	break-before: page;
}

.ss-title {
	text-align: center;
	font-size: 15pt;
	font-weight: 700;
	margin: 0 0 2mm;
}

.ss-subtitle {
	text-align: center;
	font-size: 9pt;
	margin: 0 0 3mm;
}

.ss-top {
	display: grid;
	grid-template-columns: 1fr 1.25fr 1fr;
	gap: 3mm;
	margin-bottom: 3mm;
}

.ss-panel {
	border: 1.5px solid #111;
	padding: 2mm;
}

.ss-panel table {
	font-size: 8.5pt;
}

.ss-panel td,
.ss-panel th {
	padding: 2px 4px;
}

.ss-panel td.label,
.ss-panel th.label {
	width: 5.5em;
	font-weight: 700;
	white-space: nowrap;
}

.ss-panel .fill {
	display: inline-block;
	min-width: 3em;
	border-bottom: 1px solid #111;
	padding: 0 2px;
	line-height: 1.1;
}

.ss-versus {
	font-size: 9pt;
	margin-bottom: 2mm;
}

.ss-versus table td {
	white-space: nowrap;
}

.ss-versus td.name {
	font-weight: 600;
}

.ss-note {
	font-size: 8pt;
	margin: 0 0 2mm;
}

.ss-block-title {
	font-size: 8pt;
	font-weight: 700;
	margin: 1.2mm 0 0.8mm;
}

table.ss-block {
	table-layout: fixed;
	border: 2px solid #111;
	margin-bottom: 1.6mm;
}

table.ss-block td {
	height: 5.6mm;
	padding: 0;
	font-size: 8pt;
	text-align: center;
	font-variant-numeric: tabular-nums;
	overflow: hidden;
	vertical-align: middle;
}

table.ss-block td.ss-name {
	width: 40mm;
	padding: 0 3px;
	text-align: left;
	font-weight: 600;
	white-space: nowrap;
}

table.ss-block td.ss-sr {
	width: 6mm;
	font-weight: 700;
	border-right: 2px solid #111;
}

table.ss-block td.cell {
	width: calc((100% - 46mm) / 28);
}

table.ss-block td.service-over {
	border-right: 2px solid #111;
}

.ss-footer {
	border: 1.5px solid #111;
	padding: 2mm;
	margin-top: 2mm;
}

.ss-footer h3 {
	font-size: 9pt;
	margin: 0 0 1.5mm;
}

.ss-remarks-line {
	height: 5.5mm;
	border-bottom: 1px solid #111;
}

.ss-signatures {
	display: grid;
	grid-template-columns: 1fr 1fr 1fr;
	gap: 6mm;
	margin-top: 3mm;
	font-size: 9pt;
}

.ss-signatures span.line {
	display: inline-block;
	min-width: 30mm;
	border-bottom: 1px solid #111;
}
`;
