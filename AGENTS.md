# UI and UX

- Treat mobile UX as a requirement for every UI change. Keep copy readable, controls easy to tap, focus states visible, and navigation reachable without horizontal page scrolling.
- Check affected screens at narrow phone widths (320px and 390px) as well as desktop. Account for wrapping, on-screen keyboards, and the fixed mobile navigation when laying out forms and actions.
- Validate required API response fields before rendering. Loading, network, and render failures must keep navigation visible and offer working recovery controls; a mismatched response must not blank the page.

# Shared data

- Reuse existing account profile data across features. Birth date, height, and current weight belong to `user_profiles`; derive age from birth date. Reuse `user_weight_logs` for weight history.
- Keep nutrition preferences separate from shared physical facts. Do not persist copies of age, height, current weight, or weight history in nutrition state. Extra tables require a distinct entity or relationship; table count alone does not establish 3NF.
