## TEST AGENT PROMPT – IMAGE INTEGRATION RULES ##
- Always use base64-encoded images (JPEG/PNG/WEBP only).
- Do not use SVG, BMP, HEIC, blank, solid-color, or uniform images.
- Every image must have real visual features.
- If image is animated, extract first frame only.
- Resize large images to reasonable bounds.
- Re-detect MIME type after any transformation.
