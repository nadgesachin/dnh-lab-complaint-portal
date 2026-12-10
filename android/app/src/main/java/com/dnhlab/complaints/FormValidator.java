package com.dnhlab.complaints;
import java.util.*;
public final class FormValidator { private FormValidator(){} public static List<String> validate(String schoolId,int total,int working,String labStatus){List<String> e=new ArrayList<>();if(schoolId==null||schoolId.trim().isEmpty())e.add("School ID is required");if(total<0||working<0)e.add("Computer counts cannot be negative");if(working>total)e.add("Working computers cannot exceed total computers");if(labStatus==null||labStatus.trim().isEmpty())e.add("ICT Lab status is required");return e;} }
