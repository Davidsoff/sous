<script lang="ts">
	import { Button } from '@ui-sdk/svelte/button';
	import { Field, FieldDescription, FieldError, FieldLabel } from '@ui-sdk/svelte/field';
	import {
		FileInput,
		FileInputItem,
		FileInputItemRemove,
		FileInputList,
		FileInputTrigger,
		formatFileSize,
		type FileRejection
	} from '@ui-sdk/svelte/file-input';
	import { defined } from '../cooklang/defined';
	import { PHOTO_TYPES, rejectionMessage } from '../ui/recipe-editor';
	import RecipeImage from './RecipeImage.svelte';

	interface Props {
		image: string | null;
		maxImageBytes: number;
		photos: File[];
		remotePhoto: string | null;
		error?: string | undefined;
	}

	let { image, maxImageBytes, photos = $bindable(), remotePhoto = $bindable(), error = $bindable() }: Props = $props();

	// The file input calls this only with at least one rejected file.
	function rejectPhoto(rejected: FileRejection[]) {
		error = rejectionMessage(defined(rejected.at(0)).reasons, maxImageBytes);
	}

	function choosePhotos(value: File[]) {
		photos = value;
		error = undefined;
	}

	const previewSource = (file: File) => {
		return (img: HTMLImageElement) => {
			const url = URL.createObjectURL(file);
			img.src = url;
			return () => {
				URL.revokeObjectURL(url);
			};
		};
	};
</script>

<Field {...error ? { invalid: true } : {}}>
	<FieldLabel>Photo</FieldLabel>
	<div class="photo">
		{#if photos.length === 0}
			<div class="current-photo">
				<RecipeImage src={image} alt="" />
			</div>
		{/if}
		<FileInput accept={PHOTO_TYPES} maxSize={maxImageBytes} value={photos} onValueChange={choosePhotos} onReject={rejectPhoto}>
			<FileInputList aria-label="New photo">
				<FileInputItem>
					{#snippet children({ file })}
						<img class="chosen" {@attach previewSource(file)} alt="" />
						<span class="file-name">{file.name}</span>
						<span class="hint">{formatFileSize(file.size)}</span>
						<FileInputItemRemove>Remove</FileInputItemRemove>
					{/snippet}
				</FileInputItem>
			</FileInputList>
			<FileInputTrigger>{image || photos.length > 0 ? 'Replace photo' : 'Choose a photo'}</FileInputTrigger>
		</FileInput>
	</div>
	<FieldDescription>JPEG, PNG, WebP or HEIC up to {formatFileSize(maxImageBytes)}. Large photos are scaled to 2000 px.</FieldDescription>
	{#if error}<FieldError match>{error}</FieldError>{/if}
</Field>
{#if remotePhoto && photos.length === 0}
	<div class="remote-photo">
		<p>The photo from the imported page is saved with the recipe.</p>
		<Button onclick={() => (remotePhoto = null)}>Skip the imported photo</Button>
	</div>
{/if}

<style>
	.hint {
		color: var(--ui-muted-foreground);
		font-size: 0.875rem;
	}

	.photo {
		display: flex;
		gap: 0.75rem;
		align-items: center;
		flex-wrap: wrap;
	}

	.current-photo {
		width: 6rem;
	}

	.chosen {
		width: 6rem;
		aspect-ratio: 4 / 3;
		object-fit: cover;
		border-radius: var(--ui-radius);
	}

	.photo :global([data-slot='file-input-item']) {
		display: flex;
		gap: 0.5rem;
		align-items: center;
		margin-bottom: 0.5rem;
	}

	/* ui-sdk makes this an icon button. Here it also has a text. */
	.photo :global([data-slot='file-input-item-remove']) {
		width: auto;
		gap: 0.25rem;
		padding-inline: 0.5rem;
	}

	.file-name {
		overflow-wrap: anywhere;
	}

	.remote-photo {
		display: grid;
		gap: 0.5rem;
		justify-items: start;
		font-size: 0.875rem;
	}
</style>
