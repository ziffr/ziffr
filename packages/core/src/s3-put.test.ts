// The signature of a write to S3-compatible storage (spec 0132, ticket #3518) against AWS's published examples for
// Signature Version 4 ("Authenticating Requests: Using the Authorization Header").
import { describe, expect, it } from "vitest";
import { s3Authorization, s3Path } from "./s3-put";

const key = { region: "us-east-1", accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY" };
const signature = (header: string) => header.split("Signature=")[1];

describe("s3Authorization", () => {
  it("signs AWS's PUT Object example", () => {
    const header = s3Authorization({
      ...key, method: "PUT", url: new URL(`https://examplebucket.s3.amazonaws.com/${s3Path("test$file.text")}`),
      headers: { date: "Fri, 24 May 2013 00:00:00 GMT", "x-amz-date": "20130524T000000Z", "x-amz-storage-class": "REDUCED_REDUNDANCY", "x-amz-content-sha256": "44ce7dd67c959e0d3524ffac1771dfbba87d2b6b4b4e99e42034a8b803f8b072" },
    });
    expect(header).toContain("Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request,SignedHeaders=date;host;x-amz-content-sha256;x-amz-date;x-amz-storage-class,");
    expect(signature(header)).toBe("98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd");
  });

  it("signs AWS's GET Object example", () => {
    const header = s3Authorization({
      ...key, method: "GET", url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"),
      headers: { range: "bytes=0-9", "x-amz-date": "20130524T000000Z", "x-amz-content-sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" },
    });
    expect(signature(header)).toBe("f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41");
  });
});
