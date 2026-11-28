# Saad & Shiffan’s wedding invitation

A static, mobile-first invitation. Guests tap the lantern, scroll to the courtyard, then swipe right or tap to enter the Nikaah hall. The book pages open the calendar and venue. Reduced-motion visitors can explore the still scenes.

## Deploy

Push this folder to a GitHub repository. In Vercel, choose **Add New → Project**, import that repository, and deploy from the repository root. The framework preset is **Other**. The checked-in configuration skips the build and serves the root directory. No dependencies or environment variables are required.

## Maintain the invitation

Preview over HTTP from the repository root. The mobile MP4s are silent and seekable. Regenerate the frame index with scripts/index-phone-frames.py after replacing a phone H.264 entrance or hall clip. Their filenames include the first 12 characters of the file’s SHA-256 digest. When replacing a video, update its filename, its reference in the HTML or JavaScript, and its cache rule in vercel.json. The scroll positions and book outlines correspond to the current 50 fps journey.

Event information appears in index.html and assets/nikaah.ics. The date and venue also appear in the film itself.
