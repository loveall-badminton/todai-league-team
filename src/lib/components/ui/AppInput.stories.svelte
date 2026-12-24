<script module lang="ts">
	import { defineMeta } from '@storybook/sveltekit';
	import AppInput from './AppInput.svelte';

	const { Story } = defineMeta({
		title: 'UI/AppInput',
		component: AppInput,
		args: { placeholder: '例: A-1', 'aria-label': 'コード' }
	});
</script>

<Story name="Default" />
<Story name="Invalid" args={{ value: 'A-', 'aria-invalid': 'true' }} />
<Story name="Disabled" args={{ value: 'A-1', disabled: true }} />
