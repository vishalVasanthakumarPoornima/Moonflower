// Preserve credentials/history on disk; deny unreviewed media routes in Moonflower.
const reason='Unavailable in Moonflower free-only mode. Use local files or Open Music with an explicit public-domain/Creative Commons license.'
function active(){return process.env.MOONFLOWER_FREE_ONLY==='1'}
function assertMedia(){if(active())throw Error(reason)}
module.exports={active,assertMedia,reason}
