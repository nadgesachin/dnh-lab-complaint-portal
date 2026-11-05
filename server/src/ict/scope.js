// Role-based data scope, enforced on the server for every query.
//  admin / viewer / auditor -> every school
//  operator                 -> schools in the assigned district (and block, if set)
//  teacher (school user)    -> own school only
const School = require('../models/School');

const READ_ALL = ['admin', 'viewer', 'auditor'];
const EDITORS = ['admin', 'operator', 'teacher'];
const VERIFIERS = ['admin', 'operator'];

function schoolScope(user) {
  if (READ_ALL.includes(user.role)) return {};
  if (user.role === 'operator') {
    if (!user.district) return { _id: null }; // operator without geography sees nothing
    return { district: user.district, ...(user.block ? { block: user.block } : {}) };
  }
  if (user.role === 'teacher') return { _id: user.school?._id || user.school || null };
  return { _id: null };
}

// Ids of schools this user may see (null = no restriction)
async function scopedSchoolIds(user) {
  if (READ_ALL.includes(user.role)) return null;
  return (await School.find(schoolScope(user)).select('_id').lean()).map((s) => s._id);
}

async function canSeeSchool(user, schoolId) {
  if (!schoolId) return false;
  return !!(await School.exists({ _id: schoolId, ...schoolScope(user) }));
}

module.exports = { schoolScope, scopedSchoolIds, canSeeSchool, READ_ALL, EDITORS, VERIFIERS };
