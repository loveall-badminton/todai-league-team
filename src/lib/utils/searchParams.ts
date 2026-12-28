import * as v from 'valibot';

type SearchParamValue = string | string[];

// SvelteKit 3 の page.url は読み取り専用の型なので、読むメソッドだけを要求する。
type ReadableSearchParams = Pick<URLSearchParams, 'keys' | 'getAll'>;

export function searchParamsToObject(
	searchParams: ReadableSearchParams
): Record<string, SearchParamValue> {
	const values: Record<string, SearchParamValue> = {};

	for (const key of searchParams.keys()) {
		const all = searchParams.getAll(key);
		values[key] = all.length > 1 ? all : (all[0] ?? '');
	}

	return values;
}

export function parseSearchParams<const TSchema extends v.GenericSchema>(
	searchParams: ReadableSearchParams,
	schema: TSchema,
	fallback?: v.InferOutput<TSchema>
): v.InferOutput<TSchema> {
	const result = v.safeParse(schema, searchParamsToObject(searchParams));
	return result.success ? result.output : fallback;
}
