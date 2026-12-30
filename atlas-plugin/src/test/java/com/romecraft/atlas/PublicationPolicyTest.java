package com.romecraft.atlas;
import org.junit.jupiter.api.Test;
import java.util.Set;
import static org.junit.jupiter.api.Assertions.*;
class PublicationPolicyTest {
 @Test void negativeAndPositiveCells(){assertEquals(-128,PublicationPolicy.center(-1,256));assertEquals(128,PublicationPolicy.center(0,256));assertEquals(384,PublicationPolicy.center(256,256));}
 @Test void approvalRequired(){var p=new PublicationPolicy.Place("world",256,128,128,"Roma",false);assertFalse(PublicationPolicy.allowed(false,Set.of("world"),p,p));assertFalse(PublicationPolicy.allowed(true,Set.of(),p,p));assertFalse(PublicationPolicy.allowed(true,Set.of("world"),p,null));assertTrue(PublicationPolicy.allowed(true,Set.of("world"),p,p));}
 @Test void changesRequireReapproval(){var p=new PublicationPolicy.Place("world",256,128,128,"Roma",false);assertFalse(PublicationPolicy.allowed(true,Set.of("world"),new PublicationPolicy.Place("world",256,384,128,"Roma",false),p));assertFalse(PublicationPolicy.allowed(true,Set.of("world"),new PublicationPolicy.Place("world",256,128,128,"Roma",true),p));}
 @Test void markupRemoved(){assertEquals("scriptalert1script",PublicationPolicy.safeLabel("<script>alert(1)</script>"));}
}
