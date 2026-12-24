/**
 * tailwind-merge に、テーマで足した段(layout.css の @theme)を教える。
 * 教えないと rounded-element と rounded-full のような重なりを片方に絞れず、
 * 後から渡したクラスで上書きできない。
 * layout.css に段を足したら、ここにも足す。
 */
export const twMergeConfig = {
	extend: {
		theme: {
			radius: ['container', 'element', 'control'],
			text: ['2xs']
		}
	}
};
