# A color always means a day of the week

The seven day colors are the only colors in the UI of Sous, and each color always means its day. The rest of the UI is steel gray, white and black. The look comes from the labels that professional kitchens put on food, where a cook reads the day from the color. Because of this rule, a yellow label means Tuesday on the recipe page, in the week menu, on the shopping list and in the pantry. The cost is that Sous cannot use a color for a different meaning, such as a success, a warning, a link or the main button.

The color is never the only sign. A day label always shows the short name of the day, so a person who cannot see the colors can read it.

## Exceptions

- Error text and the edges of an error use `--ui-destructive`, which is red. It is never a fill, because a red fill means Wednesday.
- Photos keep their own colors.

## Considered Options

- **One accent color for buttons and links.** This is the look that Sous had. The accent color had no meaning, and it looks like the color of a day next to a day label.
- **Black for Sunday, as in kitchens.** The main buttons of Sous are black, so Sunday would look like a button. Sous uses violet for Sunday.

## Consequences

- The main button, the current nav item, the progress bar, the links and the focus ring use the text color.
- Success and warning states use an icon and words.
- The color of a day is the same in the light theme and in the dark theme.
