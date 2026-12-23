import { expect, test } from 'vitest'
import { toTags } from '../src/youtube'

test.each([
    ['MR. Kitty - After Dark (Slowed + Reverb)', 'reuploader', 'MR. Kitty', 'After Dark (Slowed + Reverb)'],
    ['Jay-Z – 99 Problems', 'reuploader', 'Jay-Z', '99 Problems'],
    ['Artist - Song - Live', 'reuploader', 'Artist', 'Song - Live'],
    ['Me at the zoo', 'jawed', 'jawed', 'Me at the zoo'],
    ['Post-punk mix', 'Radio', 'Radio', 'Post-punk mix'],
    ['After Dark', 'Mr.Kitty - Topic', 'Mr.Kitty', 'After Dark'],
    ['Yesterday - Remastered 2009', 'The Beatles - Topic', 'The Beatles', 'Yesterday - Remastered 2009'],
])('%s by %s', (videoTitle, channel, artist, title) => {
    expect(toTags(videoTitle, channel)).toEqual({ artist, title })
})
