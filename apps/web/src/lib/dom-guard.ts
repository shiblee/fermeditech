/**
 * Browser translation (Chrome/Google Translate, Edge, Safari) replaces text nodes with its own <font>
 * elements. React still holds the original nodes, so a later update fails with
 * "Failed to execute 'removeChild' on 'Node'" and the page crashes. This guard, the workaround from
 * facebook/react#11538, makes those two DOM calls tolerate moved nodes, so translated pages keep working.
 * Runs before React (inline, with the CSP nonce) on every root layout.
 */
export const DOM_GUARD_SCRIPT = `(function(){if(typeof Node!=="function"||!Node.prototype)return;var r=Node.prototype.removeChild;Node.prototype.removeChild=function(c){if(c.parentNode!==this)return c;return r.apply(this,arguments)};var i=Node.prototype.insertBefore;Node.prototype.insertBefore=function(n,ref){if(ref&&ref.parentNode!==this)return n;return i.apply(this,arguments)}})();`;
